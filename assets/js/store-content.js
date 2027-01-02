import { homeDefaults, safeContentUrl } from './home-content.js';

export const storeUrl = 'https://half-awake-eyes.sumupstore.com/products';

export function validateStore(input) {
  if (!Array.isArray(input?.products) || input.products.length > 24) throw new Error('Use up to 24 store products.');
  return { products: input.products.map(product => {
    const result = {};
    for (const key of ['title', 'price', 'description', 'image', 'url']) {
      const value = String(product?.[key] ?? '').trim();
      if ((!value && key !== 'description') || value.length > 600) throw new Error('Add a title, display price, image and product link (maximum 600 characters each).');
      result[key] = value;
    }
    if (!safeContentUrl(result.image, true)) throw new Error('Use an HTTPS image or a path in assets/images/.');
    if (!safeContentUrl(result.url)) throw new Error('Use an HTTPS product link.');
    result.visible = product.visible !== false;
    result.soldOut = product.soldOut === true;
    return result;
  }) };
}

export function storeFromHomepage(home = {}) {
  const data = { ...homeDefaults, ...home };
  return { products: [{ title: data.merchTitle, price: data.merchPrice, description: data.merchAvailability,
    image: data.merchImage, url: safeContentUrl(data.merchUrl) ? data.merchUrl : storeUrl, visible: true, soldOut: false }] };
}

export function renderStore(input, root, { standalone = false, featured = false } = {}) {
  const { products } = validateStore(input);
  const doc = root.ownerDocument;
  const make = (tag, text, className) => {
    const element = doc.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const browse = make('a', featured ? 'Shop all' : 'View all products on SumUp ↗',
    featured ? 'shop-all button button-solid' : 'button button-outline');
  browse.href = storeUrl; browse.target = '_blank'; browse.rel = 'noopener noreferrer';
  const grid = make('div', '', 'store-products');
  for (const product of products.filter(item => item.visible)) {
    const card = make('article', '', 'store-product');
    const img = make('img');
    img.alt = product.title;
    // Have the first pair ready for the jump from the menu to the store.
    img.loading = featured && grid.childElementCount < 2 ? 'eager' : 'lazy';
    img.decoding = 'async';
    // Only these two local catalogue images have matching WebP files.
    const image = product.image.replace(/^assets\/images\/(merch-dispossession|merch-taste-of-death)\.png$/, 'assets/images/$1.webp');
    img.width = img.height = image === product.image ? 800 : 1080;
    img.src = standalone && image.startsWith('assets/') ? `../${image}` : image;
    if (featured) {
      // The title and price already identify the product within the same link.
      img.alt = '';
      const item = make(product.soldOut ? 'div' : 'a', '', 'merch-item');
      if (!product.soldOut) {
        item.href = product.url;
        item.target = '_blank';
        item.rel = 'noopener noreferrer';
      }
      item.append(img, make('h3', product.title), make('p', product.soldOut ? 'Sold out' : product.price, 'merch-price'));
      if (!product.soldOut) {
        const arrow = make('span', '↗', 'merch-action');
        arrow.setAttribute('aria-hidden', 'true');
        item.append(arrow);
      }
      card.append(item); grid.append(card); continue;
    }
    card.append(img, make('h3', product.title), make('p', product.price, 'merch-price'), make('p', product.description));
    if (product.soldOut) card.append(make('p', 'Sold out', 'eyebrow'));
    else {
      const buy = make('a', 'Choose options & buy \u2197', 'button button-solid');
      buy.href = product.url; buy.target = '_blank'; buy.rel = 'noopener noreferrer'; buy.setAttribute('aria-label', `Choose options and buy ${product.title}`); card.append(buy);
    }
    grid.append(card);
  }
  root.classList.remove('merch', 'merch-showcase');
  root.classList.add('store');
  if (featured) {
    const feature = make('div', '', 'merch-feature');
    const copy = make('div', '', 'merch-details');
    const arrow = make('span', '↗');
    arrow.setAttribute('aria-hidden', 'true');
    browse.append(arrow);
    copy.append(make('p', 'Half Awake Eyes', 'eyebrow'), make('h2', 'Official merch'));
    if (grid.children.length) copy.append(grid);
    copy.append(browse);
    feature.append(copy);
    root.classList.add('merch-showcase');
    root.replaceChildren(feature);
    return;
  }
  const heading = make('div', '', 'store-heading');
  heading.append(make('p', 'Official merch', 'eyebrow'), make(standalone ? 'h1' : 'h2', 'The store.'),
    make('p', 'Follow a product link to choose your size and complete checkout.'), browse);
  if (!grid.children.length) grid.append(make('p', 'Browse our SumUp store for current availability.'));
  root.replaceChildren(heading, grid);
}
