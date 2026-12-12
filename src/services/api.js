export class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const isForm = options.body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      ...(options.body && !isForm ? { 'content-type': 'application/json' } : {}),
      ...options.headers,
    },
    body: options.body ? (isForm ? options.body : JSON.stringify(options.body)) : undefined,
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      payload?.error || `Request failed with status ${response.status}.`,
      payload?.details,
    );
  }
  return payload;
}

const json = (method, body) => ({ method, body });

function withQuery(path, params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  return `${path}${query.size ? `?${query}` : ''}`;
}

export const api = {
  auth: {
    me: () => request('/auth/me'),
    login: (body) => request('/auth/login', json('POST', body)),
    logout: () => request('/auth/logout', json('POST', {})),
    register: (body) => request('/auth/register', json('POST', body)),
  },
  products: {
    list: (params = {}) => {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
      }
      return request(`/products${query.size ? `?${query}` : ''}`);
    },
    get: (id) => request(`/products/${encodeURIComponent(id)}`),
    categories: () => request('/categories'),
  },
  cart: {
    get: () => request('/cart'),
    add: (body) => request('/cart/items', json('POST', body)),
    update: (productId, body) => request(`/cart/items/${encodeURIComponent(productId)}`, json('PATCH', body)),
    remove: (productId) => request(`/cart/items/${encodeURIComponent(productId)}`, { method: 'DELETE' }),
    addBundle: (body) => request('/cart/bundles', json('POST', body)),
    updateBundle: (bundleId, body) => request(`/cart/bundles/${encodeURIComponent(bundleId)}`, json('PATCH', body)),
    removeBundle: (bundleId) => request(`/cart/bundles/${encodeURIComponent(bundleId)}`, { method: 'DELETE' }),
    applyCoupon: (body) => request('/cart/coupon', json('POST', body)),
    removeCoupon: () => request('/cart/coupon', { method: 'DELETE' }),
    clear: () => request('/cart', { method: 'DELETE' }),
  },
  addresses: {
    list: () => request('/addresses'),
    add: (body) => request('/addresses', json('POST', body)),
  },
  checkout: {
    place: (body) => request('/checkout', json('POST', body)),
  },
  orders: {
    list: () => request('/orders'),
    get: (id) => request(`/orders/${encodeURIComponent(id)}`),
    updateStatus: (id, status) => request(`/orders/${encodeURIComponent(id)}/status`, json('PATCH', { status })),
    invoice: (id) => request(`/orders/${encodeURIComponent(id)}/invoice`),
    reject: (id, reason) => request(`/orders/${encodeURIComponent(id)}/reject`, json('POST', { reason })),
    resubmitPrescription: (id, prescriptionId) =>
      request(`/orders/${encodeURIComponent(id)}/prescription`, json('POST', { prescriptionId })),
  },
  payments: {
    completeMock: (body) => request('/payments/mock/complete', json('POST', body)),
  },
  seller: {
    stores: () => request('/seller/stores'),
    dashboard: (params) => request(withQuery('/seller/dashboard', params)),
    products: (params) => request(withQuery('/seller/products', params)),
    createProduct: (body) => request('/seller/products', json('POST', body)),
    updateProduct: (id, body) => request(`/seller/products/${encodeURIComponent(id)}`, json('PATCH', body)),
    deleteProduct: (id) => request(`/seller/products/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },
  prescriptions: {
    list: () => request('/prescriptions'),
    upload: (file) => {
      const form = new FormData();
      form.append('file', file);
      return request('/prescriptions', { method: 'POST', body: form });
    },
    reviews: (params) => request(withQuery('/prescriptions/reviews', params)),
    review: (orderId, body) => request(`/prescriptions/reviews/${encodeURIComponent(orderId)}`, json('PATCH', body)),
  },
  marketing: {
    // Feature 16: Targeted Promos & Bundles
    listPromos: () => request('/marketing/promos'),
    createPromo: (body) => request('/marketing/promos', json('POST', body)),
    updatePromo: (id, body) => request(`/marketing/promos/${encodeURIComponent(id)}`, json('PATCH', body)),
    deletePromo: (id) => request(`/marketing/promos/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    togglePromoStatus: (id, isActive) =>
      request(`/marketing/promos/${encodeURIComponent(id)}/status`, json('PATCH', { isActive })),
    listBundles: () => request('/marketing/bundles'),
    listManagedBundles: () => request('/marketing/bundles/manage'),
    createBundle: (body) => request('/marketing/bundles', json('POST', body)),
    updateBundle: (id, body) => request(`/marketing/bundles/${encodeURIComponent(id)}`, json('PATCH', body)),
    deleteBundle: (id) => request(`/marketing/bundles/${encodeURIComponent(id)}`, { method: 'DELETE' }),

    // Feature 17: Abandoned-Cart & Refill Reminders
    getReminders: () => request('/marketing/reminders'),
    scheduleRefill: (body) => request('/marketing/reminders/refills', json('POST', body)),
    updateRefill: (id, body) =>
      request(`/marketing/reminders/refills/${encodeURIComponent(id)}`, json('PATCH', body)),
    dispatchReminders: (hours = 2) =>
      request(withQuery('/marketing/reminders/dispatch', { hours }), json('POST', {})),

    // Feature 18: Loyalty Points & Referral Program
    getLoyalty: () => request('/marketing/loyalty'),
    claimReferral: (code) => request('/marketing/loyalty/referral/claim', json('POST', { code })),
    redeemPoints: (points) => request('/marketing/loyalty/redeem', json('POST', { points })),
  },
};
