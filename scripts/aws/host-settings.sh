#!/usr/bin/env bash
# Keep an encrypted copy of the production host's four env files, and put them
# on a new host. Run it in AWS CloudShell as the account owner.
#
#   ./host-settings.sh save    <instance>   copy them from the host
#   ./host-settings.sh check   <instance>   compare the copy with the host
#   ./host-settings.sh restore <instance>   put them on a new host
#
# The copy is four SecureString parameters under /rootmail/host/, standard tier,
# which is free. The host's own role is denied them, because AWS's managed policy
# for Systems Manager would otherwise let it read every parameter; save refuses to
# run until infra/host/deny-host-settings.json is on that role. Values cross
# Systems Manager only encrypted to a key made for that one run, so its command
# history holds nothing readable. Nothing here prints a value.
set -euo pipefail
export AWS_PAGER=
MODE="${1:-}" HOST="${2:-}"
[[ "$MODE" =~ ^(save|check|restore)$ && "$HOST" =~ ^i-[0-9a-f]+$ ]] || { sed -n '5,7p' "$0" >&2; exit 2; }
ROOT="${ROOT:-/home/ubuntu/rootmail}"
PREFIX=/rootmail/host
FILES=(env.prod env.api.prod env.worker.prod env.queue.prod)
umask 077
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT

# Run a bash script on the host (Systems Manager itself uses sh) and print what it wrote.
on_host() {
  local id status script
  script="echo $(base64 -w0 <<<"$1") | base64 -d | bash"
  id=$(aws ssm send-command --instance-ids "$HOST" --document-name AWS-RunShellScript \
    --parameters "$(jq -n --arg c "$script" '{commands:[$c]}')" --query Command.CommandId --output text)
  for _ in $(seq 1 60); do
    sleep "${POLL:-2}"
    status=$(aws ssm get-command-invocation --command-id "$id" --instance-id "$HOST" --query Status --output text 2>/dev/null || echo Pending)
    case "$status" in
      Success) aws ssm get-command-invocation --command-id "$id" --instance-id "$HOST" --query StandardOutputContent --output text; return ;;
      Pending|InProgress|Delayed) ;;
      *) echo "The host command ended as $status" >&2; return 1 ;;
    esac
  done
  echo "The host did not answer in time" >&2; return 1
}
key_pair() { openssl req -x509 -newkey rsa:3072 -nodes -days 1 -subj /CN=host-settings -keyout "$1" -out "$2" 2>/dev/null; }
stored() { aws ssm get-parameter --name "$PREFIX/$1" --with-decryption --query Parameter.Value --output text | base64 -d | gunzip; }

if [[ "$MODE" == restore ]]; then
  on_host "set -e; umask 077; mkdir -p $ROOT; cd $ROOT; for f in ${FILES[*]}; do [ ! -e .\$f ] || { echo \"\$f is already there\" >&2; exit 1; }; done; openssl req -x509 -newkey rsa:3072 -nodes -days 1 -subj /CN=host-settings -keyout .restore.key -out .restore.pem 2>/dev/null; cat .restore.pem" > "$W/cert.pem"
  for f in "${FILES[@]}"; do
    # One line of base64: small enough for a command, unreadable without the host's key.
    box=$(stored "$f" | gzip -9 | openssl cms -encrypt -binary -aes256 -outform DER "$W/cert.pem" | base64 -w0)
    on_host "set -eo pipefail; umask 077; cd $ROOT; echo $box | base64 -d | openssl cms -decrypt -inform DER -inkey .restore.key -recip .restore.pem | gunzip > .$f; echo .$f restored"
  done
  on_host "cd $ROOT && rm -f .restore.key .restore.pem"
  exit
fi

if [[ "$MODE" == save ]]; then
  profile=$(aws ec2 describe-instances --instance-ids "$HOST" --query 'Reservations[0].Instances[0].IamInstanceProfile.Arn' --output text)
  role=$(aws iam get-instance-profile --instance-profile-name "${profile##*/}" --query 'InstanceProfile.Roles[0].Arn' --output text)
  account=$(cut -d: -f5 <<<"$role")
  for f in "${FILES[@]}"; do
    decision=$(aws iam simulate-principal-policy --policy-source-arn "$role" --action-names ssm:GetParameter ssm:GetParameters \
      --resource-arns "arn:aws:ssm:${AWS_REGION:-us-east-1}:$account:parameter$PREFIX/$f" --query 'EvaluationResults[].EvalDecision' --output text)
    [[ "$decision" == explicitDeny*explicitDeny ]] || {
      echo "The host could read its own copy. Put the deny on its role first:" >&2
      echo "  aws iam put-role-policy --role-name ${role##*/} --policy-name deny-host-settings --policy-document file://infra/host/deny-host-settings.json" >&2
      exit 1
    }
  done
fi

key_pair "$W/key.pem" "$W/cert.pem"
cert=$(base64 -w0 "$W/cert.pem")
for f in "${FILES[@]}"; do
  on_host "set -eo pipefail; umask 077; c=\$(mktemp); trap 'rm -f \$c' EXIT; echo $cert | base64 -d > \$c; test -s $ROOT/.$f; gzip -9c $ROOT/.$f | openssl cms -encrypt -binary -aes256 -outform DER \$c | base64 -w0" > "$W/box"
  base64 -d "$W/box" | openssl cms -decrypt -inform DER -inkey "$W/key.pem" -recip "$W/cert.pem" | gunzip > "$W/$f"
  [[ -s "$W/$f" ]] || { echo ".$f came back empty" >&2; exit 1; }
  if [[ "$MODE" == save ]]; then
    gzip -9nc "$W/$f" | base64 -w0 > "$W/value"
    # Over 4 KB would need the paid tier. Checked here, because the API's own
    # complaint about a long value can repeat the value.
    (( $(stat -c %s "$W/value") <= 4096 )) || { echo ".$f is too large for the free tier; nothing was saved for it" >&2; exit 1; }
    aws ssm put-parameter --name "$PREFIX/$f" --type SecureString --tier Standard --overwrite --value "file://$W/value" >/dev/null 2>&1 \
      || { echo "AWS refused to store .$f" >&2; exit 1; }
  fi
  if stored "$f" | cmp -s - "$W/$f"; then echo ".$f: the copy matches the host"; else echo ".$f: the copy does NOT match the host" >&2; bad=1; fi
done
exit "${bad:-0}"
