// node scripts/indexnow.mjs <marketing|developers>
// Reads the live sitemap and submits its addresses to IndexNow, which Bing,
// Yandex, Seznam and Naver share. Google does not take part: it reads the
// sitemap itself. Only our own public pages are ever sent.
const KEY = "be45c6ad35940ccbe4c8e87997167530";
const HOSTS = { marketing: "rootmail.io", developers: "developers.rootmail.io" };

const host = HOSTS[process.argv[2]];
if (!host) throw new Error("usage: indexnow.mjs <marketing|developers>");

const ours = (url) => url === `https://${host}` || url.startsWith(`https://${host}/`);
const xml = await (await fetch(`https://${host}/sitemap.xml`)).text();
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).filter(ours);
if (urlList.length === 0) throw new Error(`No addresses in https://${host}/sitemap.xml`);

const res = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "content-type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host, key: KEY, keyLocation: `https://${host}/${KEY}.txt`, urlList }),
});
console.log(`IndexNow: ${urlList.length} addresses on ${host}, HTTP ${res.status}`);
if (!res.ok) throw new Error(await res.text());
