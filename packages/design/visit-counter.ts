/**
 * Counts visits to our public sites with Umami, without cookies. What it sends
 * is described in the privacy policy, section 1: change both together.
 *
 * - Loads once the page is done, so it never delays anything a visitor sees.
 * - Stays off for Do Not Track and Global Privacy Control, and off our domains.
 * - The website id is public and shared with heypascal.me, because the free plan
 *   holds one website. Filter by hostname in Umami to tell the sites apart.
 */
export const visitCounter = `(function(){
var n=navigator,h=location.hostname;
if((h!=="rootmail.io"&&h!=="developers.rootmail.io")||n.globalPrivacyControl===true||n.doNotTrack==="1")return;
function go(){var s=document.createElement("script");s.async=true;s.src="https://cloud.umami.is/script.js";
s.dataset.websiteId="e79f05e4-9190-4177-8753-e78d7a4fbe08";s.dataset.domains="rootmail.io,developers.rootmail.io";
s.dataset.tag="rootmail";s.dataset.excludeSearch="true";s.dataset.excludeHash="true";s.dataset.doNotTrack="true";s.dataset.saltRotation="daily";
document.body.appendChild(s)}
function later(){setTimeout(go,1500)}
document.readyState==="complete"?later():addEventListener("load",later,{once:true});
})()`;
