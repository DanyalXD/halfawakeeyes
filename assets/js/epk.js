(() => {
  const portrait = document.getElementById('band-photo');
  const photos = [
    [portrait.src, portrait.srcset, portrait.alt],
    ['assets/images/contact-1600.webp', '', 'Half Awake Eyes in a vaulted passage'],
    ['assets/images/hero-1280.webp', 'assets/images/hero-640.webp 640w, assets/images/hero-1280.webp 1280w, assets/images/hero-1920.webp 1920w', 'Half Awake Eyes outside at night']
  ];
  let index = 0;
  document.querySelector('.portrait figcaption').hidden = false;
  document.querySelectorAll('[data-step]').forEach(button => {
    button.addEventListener('click', () => {
      index = (index + Number(button.dataset.step) + photos.length) % photos.length;
      const [src, srcset, alt] = photos[index];
      portrait.srcset = srcset;
      portrait.src = src;
      portrait.alt = alt;
      document.getElementById('photo-count').textContent = '0' + (index + 1) + ' / 0' + photos.length;
    });
  });

  document.querySelectorAll('[data-copy]').forEach(button => {
    button.hidden = false;
    const source = document.getElementById(button.dataset.copy);
    const feedback = button.nextElementSibling;
    let timer;
    button.addEventListener('click', async () => {
      clearTimeout(timer);
      const value = source.id === 'biography'
        ? Array.from(source.querySelectorAll('p'), p => p.textContent).join('\n\n')
        : source.textContent;
      try {
        await navigator.clipboard.writeText(value);
        feedback.textContent = 'Copied';
      } catch {
        const range = document.createRange();
        range.selectNodeContents(source);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        feedback.textContent = 'Text selected. Use Copy to save it.';
      }
      timer = setTimeout(() => { feedback.textContent = ''; }, 4000);
    });
  });
})();
