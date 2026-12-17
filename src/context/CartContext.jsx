import { useCallback, useEffect, useMemo, useState } from 'react';
import { CartContext } from './cartState';
import { useAuth } from './authState';
import { api } from '../services/api';

const EMPTY_CART = {
  items: [],
  bundles: [],
  bundleSavings: 0,
  subtotal: 0,
  totalItems: 0,
  shippingFee: 0,
  deliveryBreakdown: [],
  distanceBased: false,
  discount: 0,
  loyaltyBalance: 0,
  maxRedeemablePoints: 0,
  pointsRedeemed: 0,
  pointsDiscount: 0,
  total: 0,
  couponCode: null,
};

export function CartProvider({ children }) {
  const { user } = useAuth();
  const [savedCart, setSavedCart] = useState(EMPTY_CART);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const refreshCart = useCallback(async (addressId) => {
    if (user?.role !== 'customer') {
      return;
    }
    setLoading(true);
    try {
      setSavedCart(await api.cart.get(addressId));
      setError('');
    } catch (requestError) {
      setError(requestError.message);
      throw requestError;
    } finally {
      setLoading(false);
    }
  }, [user?.role]);

  useEffect(() => {
    let active = true;
    if (user?.role !== 'customer') return undefined;
    api.cart.get()
      .then((nextCart) => {
        if (active) {
          setSavedCart(nextCart);
          setError('');
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [user?.id, user?.role]);

  const addToCart = useCallback(async (product, quantity = 1) => {
    if (!product.isAvailable || product.stock < 1) return false;
    setSavedCart(await api.cart.add({ productId: product.id, quantity }));
    return true;
  }, []);

  const removeFromCart = useCallback(async (id) => {
    setSavedCart(await api.cart.remove(id));
  }, []);

  const updateQuantity = useCallback(async (id, quantity) => {
    if (quantity <= 0) {
      await removeFromCart(id);
      return;
    }
    setSavedCart(await api.cart.update(id, { quantity }));
  }, [removeFromCart]);

  const addBundleToCart = useCallback(async (bundleId, quantity = 1) => {
    setSavedCart(await api.cart.addBundle({ bundleId, quantity }));
    return true;
  }, []);

  const removeBundleFromCart = useCallback(async (bundleId) => {
    setSavedCart(await api.cart.removeBundle(bundleId));
  }, []);

  const updateBundleQuantity = useCallback(async (bundleId, quantity) => {
    if (quantity <= 0) {
      await removeBundleFromCart(bundleId);
      return;
    }
    setSavedCart(await api.cart.updateBundle(bundleId, { quantity }));
  }, [removeBundleFromCart]);

  const applyCoupon = useCallback(async (code) => {
    setSavedCart(await api.cart.applyCoupon({ code }));
  }, []);

  const removeCoupon = useCallback(async () => {
    setSavedCart(await api.cart.removeCoupon());
  }, []);

  const reorderFromOrder = useCallback(async (orderId) => {
    const result = await api.orders.reorder(orderId);
    setSavedCart(result.cart);
    return result;
  }, []);

  const redeemLoyaltyPoints = useCallback(async (points) => {
    const res = await api.marketing.redeemPoints(points);
    if (res && Array.isArray(res.items)) {
      setSavedCart(res);
    } else {
      setSavedCart(await api.cart.get());
    }
  }, []);

  const clearCart = useCallback(async () => {
    if (user?.role === 'customer') setSavedCart(await api.cart.clear());
  }, [user?.role]);

  const cart = user?.role === 'customer' ? savedCart : EMPTY_CART;
  const value = useMemo(() => ({
    cartItems: cart.items || [],
    cartBundles: cart.bundles || [],
    bundleSavings: cart.bundleSavings || 0,
    addToCart,
    removeFromCart,
    updateQuantity,
    addBundleToCart,
    removeBundleFromCart,
    updateBundleQuantity,
    applyCoupon,
    removeCoupon,
    redeemLoyaltyPoints,
    clearCart,
    reorderFromOrder,
    refreshCart,
    loading,
    error,
    subtotal: cart.subtotal,
    discount: cart.discount,
    couponCode: cart.couponCode,
    loyaltyBalance: cart.loyaltyBalance ?? 0,
    maxRedeemablePoints: cart.maxRedeemablePoints ?? 0,
    pointsRedeemed: cart.pointsRedeemed ?? 0,
    pointsDiscount: cart.pointsDiscount ?? 0,
    shippingFee: cart.shippingFee,
    deliveryBreakdown: cart.deliveryBreakdown || [],
    distanceBased: Boolean(cart.distanceBased),
    total: cart.total,
    totalItems: cart.totalItems,
  }), [
    cart,
    addToCart,
    removeFromCart,
    updateQuantity,
    addBundleToCart,
    removeBundleFromCart,
    updateBundleQuantity,
    applyCoupon,
    removeCoupon,
    redeemLoyaltyPoints,
    clearCart,
    reorderFromOrder,
    refreshCart,
    loading,
    error,
  ]);

  return (
    <CartContext.Provider value={value}>{children}</CartContext.Provider>
  );
}