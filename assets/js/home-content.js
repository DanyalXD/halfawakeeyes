export const homeDefaults = {
  releaseTitle: 'Half Awake Eyes',
  releaseDescription: 'Our first six tracks, all in one place. Listen on your favourite music platform.',
  releaseArtwork: 'assets/images/ep-cover-800.webp',
  firstTrack: 'The Taste of Death',
  spotify: 'https://open.spotify.com/album/1McajSMOYTvWAYRFi19CG2',
  bandcamp: 'https://halfawakeeyes.bandcamp.com/',
  youtube: 'https://www.youtube.com/@halfawakeeyes',
  merchTitle: 'The Taste of Death T-Shirt',
  merchPrice: '£20.00',
  merchAvailability: 'Limited run. Sizes XS, S, M and L. Ships from the UK.',
  merchImage: 'assets/images/merch-taste-of-death.png',
  merchUrl: 'https://half-awake-eyes.sumupstore.com/products'
};

export function safeContentUrl(value, image = false) {
  const text = String(value || '').trim();
  if (image && /^assets\/images\/[\w .%/-]+$/.test(text) && !text.includes('..')) return text;
  try { const url = new URL(text); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}

export function validateHomeContent(input) {
  const result = {};
  for (const key of Object.keys(homeDefaults)) {
    let value = String(input[key] ?? homeDefaults[key]).trim();
    if (key === 'releaseDescription' && value === 'Our first six tracks, all in one place. Play the EP below or listen wherever you usually find us.') value = homeDefaults.releaseDescription;
    if (!value || value.length > 600) throw new Error('Complete every field (maximum 600 characters).');
    if (['releaseArtwork', 'merchImage', 'spotify', 'bandcamp', 'youtube', 'merchUrl'].includes(key) && !safeContentUrl(value, key === 'releaseArtwork' || key === 'merchImage')) throw new Error('Use an HTTPS link or an image from assets/images/.');
    result[key] = value;
  }
  if (!/^https:\/\/open\.spotify\.com\/album\/[a-zA-Z0-9]+(?:\?.*)?$/.test(result.spotify)) throw new Error('Use a Spotify album link for the EP.');
  return result;
}

export function applyHomeContent(input, root = document) {
  const data = validateHomeContent({ ...homeDefaults, ...input });
  const text = (selector, value) => { const el = root.querySelector(selector); if (el) el.textContent = value; };
  // The studio list belongs to the debut EP only.
  const list = root.querySelector('#ep-tracks');
  if (list) list.hidden = new URL(data.spotify).pathname !== new URL(homeDefaults.spotify).pathname;
  const apple = root.querySelector('.streaming-links a[href*="music.apple.com"]');
  if (apple) apple.href = list?.hidden ? 'https://music.apple.com/gb/artist/half-awake-eyes/1757041838' : 'https://music.apple.com/gb/album/half-awake-eyes/1876301620';
  text('#music-title', data.releaseTitle);
  text('.release-copy > p:not(.eyebrow)', data.releaseDescription);
  text('.first-listen strong', data.firstTrack);
  text('.merch-item h3', data.merchTitle);
  text('.merch-price', data.merchPrice);
  text('.merch-note', data.merchAvailability);
  for (const [selector, src, alt] of [['.release-feature .sleeve img', data.releaseArtwork, `${data.releaseTitle} artwork`], ['.merch-photo img', data.merchImage, data.merchTitle]]) {
    const img = root.querySelector(selector); if (img) { img.src = src; img.alt = alt; }
  }
  ['spotify', 'bandcamp', 'youtube'].forEach((key, index) => { const a = root.querySelectorAll('.streaming-links a')[index]; if (a) a.href = data[key]; });
  root.querySelectorAll('a.merch-item').forEach(a => a.href = data.merchUrl);
  const photo = root.querySelector('.merch-photo');
  if (photo) {
    photo.href = data.merchImage;
    photo.setAttribute('aria-label', 'Enlarge ' + data.merchTitle);
  }
}
