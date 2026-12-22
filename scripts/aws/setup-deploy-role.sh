#!/usr/bin/env bash
# One-time AWS setup for .github/workflows/deploy.yml. Run by someone signed in
# to the rootmail AWS account with IAM rights (it changes the account):
#
#   ./scripts/aws/setup-deploy-role.sh --print   # show the exact policies, change nothing
#   ./scripts/aws/setup-deploy-role.sh --apply   # create or update them, print the role ARN
#
# It creates (or leaves in place) GitHub's OIDC identity provider, and creates
# or updates one role, rootmail-github-deploy, that:
#   - only GitHub Actions jobs of this repository running in its "production"
#     environment can assume (token audience sts.amazonaws.com);
#   - can only run the AWS-RunShellScript document on the one production host,
#     and read the result of the commands it sent. Nothing else: no EC2, IAM,
#     SES, S3 or secrets access, and no other instance or document.
# Sessions last at most one hour. No access keys are created.
#
# Env: AWS_REGION (default us-east-1), DEPLOY_INSTANCE_ID (default the current
# production host), GITHUB_REPO (default Robertpaschal/rootmail), AWS_ACCOUNT_ID
# (only for --print without credentials; --apply reads it from STS).
set -Eeuo pipefail

MODE="${1:-}"
REGION="${AWS_REGION:-us-east-1}"
INSTANCE="${DEPLOY_INSTANCE_ID:-i-0b7b3474488dc906b}"
REPO="${GITHUB_REPO:-Robertpaschal/rootmail}"
ROLE=rootmail-github-deploy
POLICY=rootmail-github-deploy-ssm
ISSUER=token.actions.githubusercontent.com

case "$MODE" in --print|--apply) ;; *) echo "usage: $0 --print | --apply" >&2; exit 2 ;; esac
[[ "$REGION" =~ ^[a-z]{2}-[a-z]+-[0-9]$ ]] || { echo "AWS_REGION looks wrong: $REGION" >&2; exit 2; }
[[ "$INSTANCE" =~ ^i-[0-9a-f]{8,17}$ ]] || { echo "DEPLOY_INSTANCE_ID looks wrong: $INSTANCE" >&2; exit 2; }
[[ "$REPO" =~ ^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ ]] || { echo "GITHUB_REPO looks wrong: $REPO" >&2; exit 2; }

if [[ "$MODE" == --apply ]]; then
  ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
else
  ACCOUNT="${AWS_ACCOUNT_ID:-123456789012}"
fi
[[ "$ACCOUNT" =~ ^[0-9]{12}$ ]] || { echo "Could not read the AWS account id" >&2; exit 1; }

trust_policy() {
  cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": { "Federated": "arn:aws:iam::$ACCOUNT:oidc-provider/$ISSUER" },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "$ISSUER:aud": "sts.amazonaws.com",
        "$ISSUER:sub": "repo:$REPO:environment:production"
      }
    }
  }]
}
EOF
}

permissions_policy() {
  cat <<EOF
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "RunShellScriptOnTheProductionHostOnly",
      "Effect": "Allow",
      "Action": "ssm:SendCommand",
      "Resource": [
        "arn:aws:ec2:$REGION:$ACCOUNT:instance/$INSTANCE",
        "arn:aws:ssm:$REGION::document/AWS-RunShellScript"
      ]
    },
    {
      "Sid": "ReadCommandResults",
      "Effect": "Allow",
      "Action": ["ssm:GetCommandInvocation", "ssm:ListCommandInvocations"],
      "Resource": "*"
    }
  ]
}
EOF
}

if [[ "$MODE" == --print ]]; then
  echo "# Role $ROLE trust policy"; trust_policy
  echo "# Role $ROLE inline policy $POLICY"; permissions_policy
  exit 0
fi

PROVIDER_ARN="arn:aws:iam::$ACCOUNT:oidc-provider/$ISSUER"
if aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$PROVIDER_ARN" >/dev/null 2>&1; then
  echo "GitHub OIDC provider already exists"
else
  # AWS trusts GitHub's certificate through its own CA store; the thumbprint is
  # required by the API shape only.
  aws iam create-open-id-connect-provider --url "https://$ISSUER" \
    --client-id-list sts.amazonaws.com \
    --thumbprint-list 6938fd4d98bab03faadb97b34396831e3780aea1 >/dev/null
  echo "Created the GitHub OIDC provider"
fi

if aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name "$ROLE" --policy-document "$(trust_policy)"
  echo "Updated the trust policy on $ROLE"
else
  aws iam create-role --role-name "$ROLE" --max-session-duration 3600 \
    --description "GitHub Actions deploy for $REPO (production environment): SSM RunShellScript on $INSTANCE only" \
    --assume-role-policy-document "$(trust_policy)" >/dev/null
  echo "Created $ROLE"
fi
aws iam put-role-policy --role-name "$ROLE" --policy-name "$POLICY" --policy-document "$(permissions_policy)"
echo "Set the inline policy $POLICY"
echo "AWS_DEPLOY_ROLE_ARN=arn:aws:iam::$ACCOUNT:role/$ROLE"
echo "DEPLOY_INSTANCE_ID=$INSTANCE"
