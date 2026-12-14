const site = 'https://halfawakeeyes.co.uk/';

function shareButton(label, title, path) {
  const url = new URL(path, site).href;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'share-action';
  button.textContent = label;
  button.setAttribute('aria-live', 'polite');
  button.dataset.analyticsIgnore = '';
  let reset;
  button.addEventListener('click', async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      button.textContent = 'Link copied';
      clearTimeout(reset);
      reset = setTimeout(() => { button.textContent = label; }, 2500);
    } catch {
      const field = document.createElement('input');
      field.className = 'share-url';
      field.setAttribute('aria-label', 'Copy this link');
      field.readOnly = true;
      field.value = url;
      button.after(field);
      field.addEventListener('blur', () => field.remove(), { once: true });
      field.select();
    }
  });
  return button;
}

export function showShare(show) {
  return shareButton('Share show', show.event || 'Half Awake Eyes live', 'shows/?gig=' + encodeURIComponent(show.id));
}

// Compare calendar days in the band's time zone. Show listings don't specify a start time.
export function countdown(date, now = new Date()) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/London' }).format(now);
  const days = (Date.parse(date) - Date.parse(today)) / 86400000;
  if (!Number.isInteger(days) || days < 0 || days > 14) return '';
  return days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : 'In ' + days + ' days';
}

export function addCountdown(parent, date) {
  const label = document.createElement('span');
  label.className = 'show-countdown';
  parent.append(label);
  const update = () => {
    const text = countdown(date);
    label.hidden = !text;
    label.textContent = text;
  };
  update();
  const timer = setInterval(() => {
    if (label.isConnected) update();
    else clearInterval(timer);
  }, 60000);
}
