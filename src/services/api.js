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
    registerDoctor: (body) => request('/auth/register-doctor', json('POST', body)),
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
    get: (addressId) => request(withQuery('/cart', addressId ? { addressId } : {})),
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
    reorder: (id) => request(`/orders/${encodeURIComponent(id)}/reorder`, json('POST', {})),
  },
  payments: {
    completeMock: (body) => request('/payments/mock/complete', json('POST', body)),
  },
  reviews: {
    list: (targetType, targetId) => {
      const query = new URLSearchParams({ targetType, targetId });
      return request(`/reviews?${query}`);
    },
    mine: () => request('/reviews/mine'),
    all: () => request('/reviews/admin/all'),
    create: (body) => request('/reviews', json('POST', body)),
    update: (id, body) => request(`/reviews/${encodeURIComponent(id)}`, json('PATCH', body)),
    remove: (id) => request(`/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    moderate: (id, visible) => request(`/reviews/${encodeURIComponent(id)}/moderation`, json('PATCH', { visible })),
  },
  complaints: {
    list: (status = '') => request(`/complaints${status ? `?status=${encodeURIComponent(status)}` : ''}`),
    create: (body) => request('/complaints', json('POST', body)),
    update: (id, body) => request(`/complaints/${encodeURIComponent(id)}`, json('PATCH', body)),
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
  doctors: {
    list: (params) => request(withQuery('/doctors', params)),
    detail: (id) => request(`/doctors/${encodeURIComponent(id)}`),
    create: (body) => request('/doctors', json('POST', body)),
    me: () => request('/doctors/me'),
    updateMe: (body) => request('/doctors/me', json('PATCH', body)),
    addAvailability: (body) => request('/doctors/me/availability', json('POST', body)),
    removeAvailability: (slotId) => request(`/doctors/me/availability/${encodeURIComponent(slotId)}`, { method: 'DELETE' }),
  },
  appointments: {
    book: (body) => request('/appointments', json('POST', body)),
    list: () => request('/appointments'),
    get: (id) => request(`/appointments/${encodeURIComponent(id)}`),
    updateStatus: (id, status) => request(`/appointments/${encodeURIComponent(id)}/status`, json('PATCH', { status })),
    updateConsultation: (id, body) => request(`/appointments/${encodeURIComponent(id)}/consultation`, json('PATCH', body)),
    messages: (id) => request(`/appointments/${encodeURIComponent(id)}/messages`),
    sendMessage: (id, body) => request(`/appointments/${encodeURIComponent(id)}/messages`, json('POST', { body })),
  },
  digitalPrescriptions: {
    issue: (appointmentId, body) => request(`/appointments/${encodeURIComponent(appointmentId)}/prescription`, json('POST', body)),
    list: () => request('/digital-prescriptions'),
    get: (id) => request(`/digital-prescriptions/${encodeURIComponent(id)}`),
    order: (id) => request(`/digital-prescriptions/${encodeURIComponent(id)}/order`, json('POST', {})),
  },
  reminders: {
    list: () => request('/reminders'),
    create: (body) => request('/reminders', json('POST', body)),
    toggle: (id, isActive) => request(`/reminders/${encodeURIComponent(id)}`, json('PATCH', { isActive })),
    log: (id, body) => request(`/reminders/${encodeURIComponent(id)}/log`, json('POST', body)),
    remove: (id) => request(`/reminders/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  },
  campaigns: {
    listApproved: () => request('/campaigns'),
    listMine: () => request('/campaigns/mine'),
    uploadDocument: (docType, file) => {
      const form = new FormData();
      form.append('docType', docType);
      form.append('file', file);
      return request('/campaigns/documents', { method: 'POST', body: form });
    },
    create: (body) => request('/campaigns', json('POST', body)),
  },
  pharmacies: {
    nearby: (params) => request(withQuery('/pharmacies/nearby', params)),
    get: (id, params) => request(withQuery(`/pharmacies/${encodeURIComponent(id)}`, params)),
  },
  broadcasts: {
    create: (body) => request('/broadcasts', json('POST', body)),
    mine: () => request('/broadcasts/mine'),
    acceptQuote: (id, quoteId) =>
      request(`/broadcasts/${encodeURIComponent(id)}/quotes/${encodeURIComponent(quoteId)}/accept`, json('POST', {})),
    cancel: (id) => request(`/broadcasts/${encodeURIComponent(id)}/cancel`, json('PATCH', {})),
    sellerInbox: (params) => request(withQuery('/broadcasts/seller/inbox', params)),
    submitQuote: (id, body) => request(`/broadcasts/${encodeURIComponent(id)}/quote`, json('POST', body)),
  },
  donations: {
    campaignDetail: (campaignId) => request(`/donations/campaigns/${encodeURIComponent(campaignId)}`),
    donate: (campaignId, body) => request(`/donations/campaigns/${encodeURIComponent(campaignId)}`, json('POST', body)),
    mine: () => request('/donations/mine'),
    addProof: (campaignId, { title, updateText, spentAmount, file }) => {
      const form = new FormData();
      form.append('title', title);
      form.append('updateText', updateText);
      form.append('spentAmount', String(spentAmount || 0));
      if (file) form.append('file', file);
      return request(`/donations/campaigns/${encodeURIComponent(campaignId)}/proofs`, { method: 'POST', body: form });
    },
  },
};
