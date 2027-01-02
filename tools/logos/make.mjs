// Writes src/art/logos.ts from Simple Icons (simpleicons.org, CC0). Run: node tools/logos/make.mjs <folder of an unpacked simple-icons package>
// To add one, give its name there and where it is used: web addresses, or a program's own kind of link ending in a colon.
import { readFileSync, writeFileSync } from 'node:fs';
const from = process.argv[2];
const USED = {
  claude: 'claude.ai claude.com', googlegemini: 'gemini.google.com', spotify: 'spotify.com spotify:', youtubemusic: 'music.youtube.com', youtube: 'youtube.com youtu.be', garmin: 'garmin.com', facebook: 'facebook.com fb.com', messenger: 'messenger.com',
  instagram: 'instagram.com', threads: 'threads.net threads.com', whatsapp: 'whatsapp.com whatsapp:', telegram: 'telegram.org t.me tg:', signal: 'signal.org sgnl:', discord: 'discord.com discord:', reddit: 'reddit.com', x: 'x.com twitter.com', tiktok: 'tiktok.com', pinterest: 'pinterest.com pinterest.co.uk', bluesky: 'bsky.app', twitch: 'twitch.tv',
  gmail: 'mail.google.com gmail.com', googlecalendar: 'calendar.google.com', googledrive: 'drive.google.com', googlemaps: 'maps.google.com', googlephotos: 'photos.google.com', googledocs: 'docs.google.com', googlekeep: 'keep.google.com', google: 'google.com google.co.uk', protonmail: 'mail.proton.me', proton: 'proton.me', dropbox: 'dropbox.com', notion: 'notion.so notion.com notion:', todoist: 'todoist.com', trello: 'trello.com', zoom: 'zoom.us zoom.com zoommtg:', obsidian: 'obsidian.md obsidian:', figma: 'figma.com',
  monzo: 'monzo.com', starlingbank: 'starlingbank.com', revolut: 'revolut.com', paypal: 'paypal.com', wise: 'wise.com', klarna: 'klarna.com', barclays: 'barclays.co.uk', hsbc: 'hsbc.co.uk', americanexpress: 'americanexpress.com',
  strava: 'strava.com', hevy: 'hevy.com hevyapp.com', duolingo: 'duolingo.com', goodreads: 'goodreads.com', audible: 'audible.co.uk audible.com', letterboxd: 'letterboxd.com', imdb: 'imdb.com', trakt: 'trakt.tv', wikipedia: 'wikipedia.org', netflix: 'netflix.com', itvx: 'itv.com', plex: 'plex.tv', applemusic: 'music.apple.com', soundcloud: 'soundcloud.com',
  ebay: 'ebay.co.uk ebay.com', etsy: 'etsy.com', vinted: 'vinted.co.uk', tesco: 'tesco.com', asda: 'asda.com', lidl: 'lidl.co.uk', ikea: 'ikea.com', deliveroo: 'deliveroo.co.uk', justeat: 'just-eat.co.uk', ubereats: 'ubereats.com', uber: 'uber.com', airbnb: 'airbnb.co.uk airbnb.com', bookingdotcom: 'booking.com', tripadvisor: 'tripadvisor.co.uk tripadvisor.com',
  steam: 'steampowered.com steamcommunity.com steam:', epicgames: 'epicgames.com com.epicgames.launcher:', github: 'github.com', supabase: 'supabase.com', perplexity: 'perplexity.ai',
};
const all = JSON.parse(readFileSync(`${from}/data/simple-icons.json`, 'utf8'));
const icons = Array.isArray(all) ? all : all.icons;
const plain = t => t.toLowerCase().replace(/\+/g, 'plus').replace(/\./g, 'dot').replace(/&/g, 'and').normalize('NFD').replace(/[^a-z\d]/g, '');
const rows = Object.entries(USED).map(([slug, used]) => {
  const d = /<path d="([^"]+)"/.exec(readFileSync(`${from}/icons/${slug}.svg`, 'utf8'))[1], i = icons.find(x => (x.slug ?? plain(x.title)) === slug);
  if (!i) throw new Error(`no colour for ${slug}`);
  return `  { used: '${used}', hex: '#${i.hex}', d: '${d}' },`;
});
writeFileSync(new URL('../../src/art/logos.ts', import.meta.url), `/** Logos of well-known sites and programs, from Simple Icons (simpleicons.org, CC0), on a 24 by 24 grid. The marks belong to their owners. Made by tools/logos/make.mjs. */
export const logos: { used: string; hex: string; d: string }[] = [
${rows.join('\n')}
];
`);
