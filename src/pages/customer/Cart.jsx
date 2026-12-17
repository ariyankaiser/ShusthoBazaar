import { Link, useLocation } from 'react-router-dom';
import { Trash2, ShoppingBag, ArrowRight, Truck, RotateCcw, Package, Award } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useCart } from '../../context/cartState';

export default function Cart() {
  const {
    cartItems,
    cartBundles,
    bundleSavings,
    removeFromCart,
    updateQuantity,
    removeBundleFromCart,
    updateBundleQuantity,
    subtotal,
    discount,
    couponCode,
    loyaltyBalance,
    maxRedeemablePoints,
    pointsRedeemed,
    pointsDiscount,
    shippingFee,
    total,
    clearCart,
    applyCoupon,
    removeCoupon,
    redeemLoyaltyPoints,
    loading,
    error: cartError,
  } = useCart();
  const reorderNotice = useLocation().state?.reorderNotice;
  const [couponInput, setCouponInput] = useState('');
  const [pointsInput, setPointsInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    setPointsInput(pointsRedeemed > 0 ? String(pointsRedeemed) : '');
  }, [pointsRedeemed]);

  const runAction = async (action) => {
    try {
      await action();
      setError('');
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const clampPoints = (val) => {
    const num = Math.floor(Number(val) || 0);
    return Math.max(0, Math.min(maxRedeemablePoints, num));
  };

  if (loading) {
    return <div className="p-12 text-center text-sm text-slate-600" role="status">Loading your cart…</div>;
  }

  if (cartItems.length === 0 && cartBundles.length === 0) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-16 text-center">
        <div className="w-20 h-20 bg-teal-50 text-teal-700 rounded-full flex items-center justify-center mx-auto mb-4">
          <ShoppingBag className="w-10 h-10" />
        </div>
        <h2 className="text-2xl font-bold text-slate-900 mb-2">Your Shopping Cart is Empty</h2>
        <p className="text-slate-600 mb-8 max-w-md mx-auto">
          Your cart has no medicines or bundles added yet. Browse our catalog or explore healthcare bundles to get started.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link
            to="/products"
            className="inline-flex items-center gap-2 px-6 py-3 bg-teal-700 hover:bg-teal-800 text-white rounded-lg font-semibold text-sm shadow-sm transition-colors"
          >
            Browse Product Catalog <ArrowRight className="w-4 h-4" />
          </Link>
          <Link
            to="/rewards"
            className="inline-flex items-center gap-2 px-6 py-3 border border-teal-700 text-teal-700 hover:bg-teal-50 rounded-lg font-semibold text-sm transition-colors"
          >
            View Healthcare Bundles
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 py-8">
      <h1 className="text-3xl font-bold text-slate-900 mb-2">Shopping Cart</h1>
      <p className="text-sm text-slate-600 mb-8">Review your selected medicines, bundles, and optional coupon or loyalty points.</p>

      {reorderNotice && (
        <div role="status" className="mb-6 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-900">
          <p className="flex items-center gap-2 font-semibold">
            <RotateCcw className="h-4 w-4" />
            Items from order {reorderNotice.orderId} were added to your cart.
          </p>
          {reorderNotice.partial && (
            <ul className="mt-2 list-disc pl-6 text-amber-800">
              {reorderNotice.added.filter((item) => item.quantity < item.requested).map((item) => (
                <li key={item.productId}>{item.name}: only {item.quantity} of {item.requested} added (limited stock).</li>
              ))}
            </ul>
          )}
          {reorderNotice.skipped.length > 0 && (
            <ul className="mt-2 list-disc pl-6 text-rose-700">
              {reorderNotice.skipped.map((item) => (
                <li key={item.productId}>
                  {item.name} was not added: {{
                    unavailable: 'no longer sold',
                    out_of_stock: 'out of stock',
                    cart_limit_reached: 'your cart already holds all the available stock',
                  }[item.reason]}.
                </li>
              ))}
            </ul>
          )}
          <p className="mt-2 text-xs text-teal-800">Prices shown are today&apos;s prices and may differ from your earlier order.</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 flex flex-col gap-4">
          {/* Locked Healthcare Bundles */}
          {cartBundles.length > 0 && (
            <div className="bg-white rounded-xl border border-teal-200 overflow-hidden shadow-xs">
              <div className="px-6 py-4 bg-teal-50/70 border-b border-teal-100 flex items-center justify-between">
                <span className="font-bold text-sm text-teal-950 flex items-center gap-2">
                  <Package className="w-4 h-4 text-teal-700" />
                  Healthcare Bundles ({cartBundles.length})
                </span>
                <span className="text-[11px] font-medium text-teal-800">Fixed pack contents</span>
              </div>

              <div className="divide-y divide-slate-100">
                {cartBundles.map((bundle) => (
                  <div key={bundle.id} className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{bundle.name}</span>
                        {bundle.savings > 0 && (
                          <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                            Save ৳{(bundle.savings * bundle.quantity).toFixed(2)}
                          </span>
                        )}
                      </div>
                      {bundle.seller_name && (
                        <p className="text-xs text-slate-500">Seller: {bundle.seller_name}</p>
                      )}
                      <ul className="mt-1 space-y-0.5 text-xs text-slate-600">
                        {bundle.items.map((bItem) => (
                          <li key={bItem.product_id}>
                            • {bItem.name} × {bItem.quantity} per bundle
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto">
                      <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                        <button
                          aria-label={`Decrease ${bundle.name} quantity`}
                          onClick={() => runAction(() => updateBundleQuantity(bundle.id, bundle.quantity - 1))}
                          className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 font-bold transition-colors"
                        >
                          -
                        </button>
                        <span className="px-3 py-1.5 font-mono text-xs font-semibold text-slate-900 bg-white">
                          {bundle.quantity}
                        </span>
                        <button
                          aria-label={`Increase ${bundle.name} quantity`}
                          disabled={bundle.quantity >= bundle.maxQuantity}
                          onClick={() => runAction(() => updateBundleQuantity(bundle.id, bundle.quantity + 1))}
                          className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40 font-bold transition-colors"
                        >
                          +
                        </button>
                      </div>

                      <div className="text-right min-w-[85px]">
                        {bundle.savings > 0 && (
                          <p className="text-xs text-slate-400 line-through">
                            ৳{(bundle.originalTotal * bundle.quantity).toFixed(2)}
                          </p>
                        )}
                        <p className="text-sm font-bold text-teal-800">
                          ৳{(bundle.bundlePrice * bundle.quantity).toFixed(2)}
                        </p>
                        <p className="text-[10px] text-slate-400">৳{bundle.bundlePrice.toFixed(2)} / bundle</p>
                      </div>

                      <button
                        onClick={() => runAction(() => removeBundleFromCart(bundle.id))}
                        className="p-2 text-slate-400 hover:text-rose-600 transition-colors"
                        title="Remove Bundle"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Individual Medicine Items */}
          {cartItems.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <span className="font-bold text-sm text-slate-900">Medicine Items ({cartItems.length})</span>
                <button onClick={() => runAction(clearCart)} className="text-xs font-semibold text-rose-600 hover:underline">
                  Clear Cart
                </button>
              </div>

              <div className="divide-y divide-slate-100">
                {cartItems.map((item) => (
                  <div key={item.id} className="p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className="w-16 h-16 rounded-lg bg-slate-100 border border-slate-100 p-1 flex-shrink-0 flex items-center justify-center">
                        <img src={item.image} alt={item.name} className="w-full h-full object-cover rounded" />
                      </div>
                      <div>
                        <Link to={`/products/${item.id}`} className="font-bold text-slate-900 hover:text-teal-700 transition-colors">
                          {item.name}
                        </Link>
                        <p className="text-xs text-teal-700 font-medium">{item.generic}</p>
                        <p className="text-xs text-slate-500 mt-1">Seller: {item.sellerName}</p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto">
                      <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                        <button aria-label={`Decrease ${item.name} quantity`} onClick={() => runAction(() => updateQuantity(item.id, item.quantity - 1))} className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 font-bold transition-colors">
                          -
                        </button>
                        <span className="px-3 py-1.5 font-mono text-xs font-semibold text-slate-900 bg-white">{item.quantity}</span>
                        <button aria-label={`Increase ${item.name} quantity`} disabled={item.quantity >= item.stock} onClick={() => runAction(() => updateQuantity(item.id, item.quantity + 1))} className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-40 font-bold transition-colors">
                          +
                        </button>
                      </div>

                      <div className="text-right min-w-[70px]">
                        <p className="text-sm font-bold text-slate-900">৳{item.price * item.quantity}</p>
                        <p className="text-[10px] text-slate-400">৳{item.price} each</p>
                      </div>

                      <button onClick={() => runAction(() => removeFromCart(item.id))} className="p-2 text-slate-400 hover:text-rose-600 transition-colors" title="Remove Item">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-teal-50 border border-teal-200 rounded-xl p-4 flex items-start gap-3">
            <Truck className="w-5 h-5 text-teal-700 mt-0.5 flex-shrink-0" />
            <div className="text-xs text-teal-900">
              <span className="font-bold">Temperature-Controlled Express Dispatch:</span> All items are packed in insulated containers under DGDA compliance guidelines to maintain medicine efficacy.
            </div>
          </div>
        </div>

        <div className="lg:col-span-4">
          <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs sticky top-24">
            <h3 className="font-bold text-slate-900 text-base mb-4 pb-3 border-b border-slate-100">Order Summary</h3>

            <div className="flex flex-col gap-3 text-sm mb-5">
              <div className="flex items-center justify-between text-slate-600">
                <span>Subtotal</span>
                <span className="font-semibold text-slate-900">৳{subtotal}</span>
              </div>
              {bundleSavings > 0 && (
                <div className="flex items-center justify-between text-teal-700">
                  <span>Bundle Savings</span>
                  <span className="font-semibold">Included (−৳{bundleSavings})</span>
                </div>
              )}
              <div className="flex items-center justify-between text-slate-600">
                <span>Express Delivery (Dhaka)</span>
                <span className="font-semibold text-slate-900">৳{shippingFee}</span>
              </div>
              {discount > 0 && (
                <div className="flex items-center justify-between text-emerald-700">
                  <span>Coupon {couponCode}</span>
                  <span className="font-semibold">−৳{discount}</span>
                </div>
              )}
              {pointsDiscount > 0 && (
                <div className="flex items-center justify-between text-teal-700">
                  <span>Loyalty Points ({pointsRedeemed} pts)</span>
                  <span className="font-semibold">−৳{pointsDiscount}</span>
                </div>
              )}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-base font-bold text-slate-900">
                <span>Total Amount</span>
                <span className="text-teal-700 text-xl">৳{total}</span>
              </div>
            </div>

            {/* Optional Coupon Input */}
            <div className="mb-4">
              {couponCode ? (
                <div className="flex items-center justify-between rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                  <span>Coupon {couponCode} applied</span>
                  <button type="button" onClick={() => runAction(removeCoupon)} className="font-semibold underline">Remove</button>
                </div>
              ) : (
                <form onSubmit={(event) => {
                  event.preventDefault();
                  runAction(async () => {
                    await applyCoupon(couponInput);
                    setCouponInput('');
                  });
                }} className="flex gap-2">
                  <input aria-label="Coupon code" value={couponInput} onChange={(event) => setCouponInput(event.target.value)} placeholder="Optional coupon code" className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                  <button type="submit" className="rounded-lg border border-teal-700 px-3 py-2 text-sm font-semibold text-teal-700 hover:bg-teal-50">Apply</button>
                </form>
              )}
            </div>

            {/* Redeem Loyalty Points Directly in Cart */}
            <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-teal-700" /> Redeem Loyalty Points
                </span>
                <span className="font-semibold text-teal-800">
                  {loyaltyBalance} pts available
                </span>
              </div>

              {loyaltyBalance === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Earn 5 pts per ৳100 spent (1 pt = ৳1).
                </p>
              ) : (
                <>
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-white">
                      <button
                        type="button"
                        aria-label="Decrease loyalty points"
                        disabled={clampPoints(pointsInput) <= 0}
                        onClick={() => {
                          const next = Math.max(0, clampPoints(pointsInput) - 1);
                          setPointsInput(String(next));
                        }}
                        className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 font-bold text-xs"
                      >
                        -
                      </button>
                      <input
                        type="number"
                        aria-label="Loyalty points to redeem"
                        min="0"
                        max={maxRedeemablePoints}
                        value={pointsInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setPointsInput('');
                            return;
                          }
                          setPointsInput(String(clampPoints(raw)));
                        }}
                        placeholder="0"
                        className="w-16 text-center font-mono text-xs font-semibold text-slate-900 py-1.5 focus:outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Increase loyalty points"
                        disabled={clampPoints(pointsInput) >= maxRedeemablePoints}
                        onClick={() => {
                          const next = Math.min(maxRedeemablePoints, clampPoints(pointsInput) + 1);
                          setPointsInput(String(next));
                        }}
                        className="px-2.5 py-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40 font-bold text-xs"
                      >
                        +
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={maxRedeemablePoints <= 0}
                      onClick={() => {
                        setPointsInput(String(maxRedeemablePoints));
                        runAction(() => redeemLoyaltyPoints(maxRedeemablePoints));
                      }}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      Max ({maxRedeemablePoints})
                    </button>

                    <button
                      type="button"
                      disabled={maxRedeemablePoints <= 0 && pointsRedeemed === 0}
                      onClick={() => runAction(() => redeemLoyaltyPoints(clampPoints(pointsInput)))}
                      className="flex-1 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800 disabled:bg-slate-300"
                    >
                      Apply
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span>1 pt = ৳1 · Max usable on this order: {maxRedeemablePoints} pts</span>
                    {pointsRedeemed > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPointsInput('');
                          runAction(() => redeemLoyaltyPoints(0));
                        }}
                        className="font-semibold text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            {(error || cartError) && <p role="alert" className="mb-4 text-sm text-rose-700">{error || cartError}</p>}

            <Link
              to="/checkout"
              className="w-full py-3.5 bg-teal-700 hover:bg-teal-800 text-white rounded-xl font-semibold text-sm shadow-sm transition-all flex items-center justify-center gap-2"
            >
              Proceed to Checkout <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}