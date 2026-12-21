import { useEffect, useRef, useState } from "react";
import { Outlet, Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useCart } from "../context/cartState";
import {
  Bell,
  MapPin,
  Search,
  ShoppingBag,
  LogIn,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { useAuth } from "../context/authState";
import { api } from "../services/api";

export default function CustomerLayout() {
  const { totalItems, subtotal, addToCart } = useCart();
  const { user, logout, error: authError } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const bellRef = useRef(null);

  const [search, setSearch] = useState("");
  const [bellOpen, setBellOpen] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [refills, setRefills] = useState([]);
  const [cartAbandonedAlert, setCartAbandonedAlert] = useState(false);

  const submitSearch = (event) => {
    event.preventDefault();
    navigate(`/products?search=${encodeURIComponent(search.trim())}`);
  };

  // Close notification dropdown on route change
  useEffect(() => {
    setBellOpen(false);
  }, [location.pathname]);

  // Close notification dropdown when clicking outside
  useEffect(() => {
    if (!bellOpen) return;
    const handleClickOutside = (event) => {
      if (bellRef.current && !bellRef.current.contains(event.target)) {
        setBellOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [bellOpen]);

  useEffect(() => {
    if (user?.role !== "customer") {
      setAlerts([]);
      setRefills([]);
      return;
    }
    let cancelled = false;
    api.marketing
      .getReminders()
      .then((res) => {
        if (!cancelled) {
          setRefills(res.refills || []);
          setAlerts(
            (res.notifications || []).filter(
              (n) => n.reminder_type !== "abandoned_cart"
            )
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.role, totalItems]);

useEffect(() => {
    if (user?.role !== "customer" || totalItems === 0) {
      localStorage.removeItem("sb_cart_abandoned_since");
      setCartAbandonedAlert(false);
      return;
    }

    let since = Number(localStorage.getItem("sb_cart_abandoned_since"));
    if (!since) {
      since = Date.now();
      localStorage.setItem("sb_cart_abandoned_since", String(since));
    }

    const remaining = 5000 - (Date.now() - since);
    if (remaining <= 0) {
      setCartAbandonedAlert(true);
      return;
    }

    const timer = setTimeout(() => {
      setCartAbandonedAlert(true);
    }, remaining);
    return () => clearTimeout(timer);
  }, [user?.role, totalItems]);
  
  const combinedAlerts = [
    ...(cartAbandonedAlert && totalItems > 0
      ? [
          {
            id: "live-abandoned-cart",
            reminder_type: "abandoned_cart",
            subject: "You left medicines in your ShusthoBazaar cart",
            message: `You still have ${totalItems} item(s) waiting in your cart. Complete checkout before stock runs out.`,
            sent_at: new Date().toISOString(),
          },
        ]
      : []),
    ...alerts,
  ];

  const handleAlertClick = async (n) => {
    setBellOpen(false);
    if (n.reminder_type === "abandoned_cart") {
      navigate("/cart");
      return;
    }

    const linkedRefill =
      refills.find((r) => Number(r.id) === Number(n.reference_id)) || refills[0];

    const medName =
      linkedRefill?.product_name ||
      (n.subject ? n.subject.replace(/^Time to refill\s+/i, "").trim() : "");

    try {
      const prodRes = await api.products.list(medName ? { search: medName } : {});
      const list = prodRes.products || prodRes.items || [];
      const match =
        list.find(
          (p) =>
            linkedRefill?.product_id != null &&
            String(p.id).replace(/\D/g, "") === String(linkedRefill.product_id)
        ) || list[0];

      if (match) {
        await addToCart(match, 1);
      } else if (linkedRefill?.product_id != null) {
        await api.cart.add({
          productId: `prod-${linkedRefill.product_id}`,
          quantity: 1,
        });
      }
    } catch {
      // still navigate to cart
    }

    navigate("/cart");
  };

  const navLinkClass = ({ isActive }) =>
    `px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap font-medium ${
      isActive
        ? "bg-teal-50 text-teal-800 font-semibold"
        : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
    }`;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col antialiased">
      {/* Top Utility Announcement Bar */}
      <div className="bg-slate-100 border-b border-slate-200 px-4 py-2 text-xs">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-slate-600">
            <span className="h-2 w-2 rounded-full bg-teal-600 animate-pulse"></span>

            <span>24/7 Verified Pharmacist Hotline:</span>

            <a
              href="tel:16247"
              className="text-teal-700 font-semibold hover:underline"
            >
              16247
            </a>

            <span className="text-slate-300">•</span>

            <span>
              Express Medicine Dispatch in 90 Mins across Dhaka
            </span>
          </div>

          {authError && (
            <p
              role="alert"
              className="bg-rose-50 px-4 py-2 text-center text-xs text-rose-700"
            >
              {authError}
            </p>
          )}

          <div className="flex items-center gap-4 text-slate-600">
            <div className="flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-teal-600" />

              <span>
                Delivering to:{" "}
                <strong className="text-slate-900">
                  Dhaka / Gulshan-2
                </strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-50 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 h-20 flex items-center justify-between gap-4">

          {/* Brand Logo */}
          <Link to="/" className="flex shrink-0 items-center gap-2">
            <img
              src="/logo.png"
              alt=""
              className="h-11 w-9 object-contain"
            />

            <span className="text-lg font-extrabold tracking-tight text-teal-900">
              shusthoBazaar
            </span>
          </Link>

          {/* Search Bar */}
          <form
            onSubmit={submitSearch}
            className="mx-4 hidden max-w-xl flex-1 items-center md:flex"
          >
            <div className="relative flex w-full items-center">
              <Search className="absolute left-3.5 text-slate-400 w-4 h-4 pointer-events-none" />

              <input
                type="search"
                placeholder="Search medicine, generic name, symptoms, or doctor..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="w-full h-11 pl-10 pr-14 rounded-lg bg-slate-50 text-slate-900 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600 transition-all"
              />

              <button
                type="submit"
                className="absolute right-2 rounded-md bg-teal-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Search
              </button>
            </div>
          </form>

          {/* Actions: Alerts Bell, Cart & Profile */}
          <div className="flex items-center gap-4 shrink-0">
            {user?.role === "customer" && (
              <div className="relative" ref={bellRef}>
                <button
                  type="button"
                  onClick={() => setBellOpen((prev) => !prev)}
                  className="relative p-2 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                  title="Cart & Refill Alerts"
                  aria-label="Cart and refill alerts"
                >
                  <Bell className="w-6 h-6 text-slate-700" />
                  {combinedAlerts.length > 0 && (
                    <span className="absolute -top-1 -right-1 bg-rose-600 text-white font-bold rounded-full h-4 min-w-4 px-1 flex items-center justify-center text-[10px]">
                      {combinedAlerts.length}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-slate-200 bg-white shadow-lg p-3 z-50 space-y-2">
                    <div className="flex items-center justify-between px-1 pb-1 border-b border-slate-100">
                      <span className="text-xs font-bold text-slate-900">
                        Cart &amp; Refill Alerts ({combinedAlerts.length})
                      </span>
                      <Link
                        to="/rewards"
                        onClick={() => setBellOpen(false)}
                        className="text-[11px] font-semibold text-teal-700 hover:underline"
                      >
                        Manage
                      </Link>
                    </div>

                    {combinedAlerts.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3 px-1">
                        No active alerts. Leave an item in your cart for 15s or schedule a refill.
                      </p>
                    ) : (
                      <ul className="space-y-2 max-h-72 overflow-y-auto">
                        {combinedAlerts.map((n) => (
                          <li key={n.id}>
                            <button
                              type="button"
                              onClick={() => handleAlertClick(n)}
                              className="w-full text-left rounded-xl border border-slate-100 bg-slate-50 hover:border-teal-500 hover:bg-teal-50/40 p-2.5 text-xs space-y-1 transition-colors cursor-pointer"
                            >
                              <p className="font-bold text-slate-900">{n.subject}</p>
                              <p className="text-slate-600 line-clamp-2">{n.message}</p>
                              <p className="text-[11px] font-semibold text-teal-700">
                                {n.reminder_type === "abandoned_cart"
                                  ? "Open cart →"
                                  : "Add medicine & go to cart →"}
                              </p>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            <Link
              to="/cart"
              className="flex items-center gap-2.5 p-2 rounded-lg hover:bg-slate-100 transition-colors"
            >
              <div className="relative">
                <ShoppingBag className="w-6 h-6 text-slate-700" />

                {totalItems > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white font-bold rounded-full h-4 w-4 flex items-center justify-center text-[10px]">
                    {totalItems}
                  </span>
                )}
              </div>

              <div className="hidden sm:block text-left">
                <p className="text-[10px] text-slate-500 uppercase leading-none">
                  Cart
                </p>

                <p className="text-xs font-bold text-slate-900 leading-none mt-1">
                  ৳ {subtotal}
                </p>
              </div>
            </Link>

            <div className="h-8 w-px bg-slate-200"></div>

            {user ? (
              <div className="flex items-center gap-2">
                <div className="hidden text-right sm:block">
                  <p className="text-xs font-bold leading-none text-slate-900">
                    {user.name}
                  </p>

                  <p className="mt-1 text-[10px] capitalize leading-none text-slate-500">
                    {user.role} demo account
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate("/");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  title="Sign out"
                >
                  <LogOut className="h-4 w-4" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <LogIn className="h-4 w-4" />
                Sign in
              </Link>
            )}
          </div>
        </div>

        {/* Navigation Bar Links */}
        <div className="border-t border-slate-100 bg-white">
          <div className="max-w-7xl mx-auto px-4">
            <nav className="flex items-center gap-1 py-2 overflow-x-auto text-sm">

              <NavLink to="/" end className={navLinkClass}>
                Medicines
              </NavLink>

              <NavLink to="/products" className={navLinkClass}>
                Product Catalog
              </NavLink>

              {/* NEW: Nearby Pharmacies */}
              <NavLink to="/pharmacies" className={navLinkClass}>
                Nearby Pharmacies
              </NavLink>

              <NavLink to="/bundles" className={navLinkClass}>
                Bundles
              </NavLink>

              {user && (
                <NavLink to="/rewards" className={navLinkClass}>
                  Rewards
                </NavLink>
              )}

              <NavLink to="/doctors" className={navLinkClass}>
                Doctors
              </NavLink>

              <NavLink to="/campaigns" className={navLinkClass}>
                Campaigns
              </NavLink>

              <NavLink to="/cart" className={navLinkClass}>
                Cart
              </NavLink>

              <NavLink to="/checkout" className={navLinkClass}>
                Checkout
              </NavLink>

              {user && (
                <NavLink to="/orders" className={navLinkClass}>
                  My Orders
                </NavLink>
              )}

              {user?.role === 'customer' && (
                <>
                  <NavLink to="/urgent-broadcast" className={navLinkClass}>
                    Urgent Rx
                  </NavLink>
                  <NavLink to="/appointments" className={navLinkClass}>
                    Appointments
                  </NavLink>
                  <NavLink to="/prescriptions" className={navLinkClass}>
                    Rx &amp; Reminders
                  </NavLink>
                  <NavLink to="/feedback" className={navLinkClass}>
                    Reviews &amp; Complaints
                  </NavLink>
                </>
              )}

              {user?.role === 'doctor' && (
                <NavLink
                  to="/doctor/dashboard"
                  className="ml-auto whitespace-nowrap rounded-lg bg-teal-700 px-3.5 py-1.5 font-medium text-white hover:bg-teal-800"
                >
                  Doctor Portal →
                </NavLink>
              )}

              {user?.role === 'seller' && (
                <NavLink
                  to="/seller/dashboard"
                  className="ml-auto whitespace-nowrap rounded-lg bg-teal-700 px-3.5 py-1.5 font-medium text-white hover:bg-teal-800"
                >
                  Seller Center →
                </NavLink>
              )}

              {user?.role === "admin" && (
                <NavLink
                  to="/admin"
                  className="ml-auto whitespace-nowrap rounded-lg bg-teal-700 px-3.5 py-1.5 font-medium text-white hover:bg-teal-800"
                >
                  Admin Workspace →
                </NavLink>
              )}

            </nav>
          </div>
        </div>
      </header>

      {/* Dynamic Page Content */}
      <main className="flex-1 w-full">
        <Outlet />
      </main>

      {/* Professional Footer */}
      <footer className="bg-white border-t border-slate-200 mt-16">
        <div className="max-w-7xl mx-auto px-4 py-12">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 pb-12 border-b border-slate-100">

            {/* Company Information */}
            <div className="lg:col-span-2 flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <img
                  src="/logo.png"
                  alt=""
                  className="h-10 w-8 object-contain"
                />

                <span className="text-lg font-extrabold tracking-tight text-teal-900">
                  shusthoBazaar
                </span>
              </div>

              <p className="text-slate-600 text-sm max-w-sm">
                Bangladesh&apos;s digital medical infrastructure connecting
                registered pharmacies, verified specialist doctors, and
                cold-chain door-to-door delivery.
              </p>

              <div className="flex items-center gap-2 mt-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-50 text-teal-800 text-xs rounded-full font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  DGDA Licensed Pharmacy Portal
                </span>
              </div>
            </div>

            {/* Customer Services */}
            <div className="flex flex-col gap-3">
              <h3 className="font-bold text-slate-900 text-sm">
                Customer Services
              </h3>

              <ul className="flex flex-col gap-2 text-sm text-slate-600">
                <li>
                  <Link
                    to="/products"
                    className="hover:text-teal-700 transition-colors"
                  >
                    Authentic OTC & Rx Medicines
                  </Link>
                </li>

                <li>
                  <Link
                    to="/bundles"
                    className="hover:text-teal-700 transition-colors"
                  >
                    Care & Wellness Bundles
                  </Link>
                </li>

                <li>
                  <Link
                    to="/rewards"
                    className="hover:text-teal-700 transition-colors"
                  >
                    Loyalty Rewards & Promos
                  </Link>
                </li>
                <li>
                  <Link
                    to="/cart"
                    className="hover:text-teal-700 transition-colors"
                  >
                    Shopping Cart & Refills
                  </Link>
                </li>

                <li>
                  <Link
                    to="/orders"
                    className="hover:text-teal-700 transition-colors"
                  >
                    My Orders & Tracking
                  </Link>
                </li>

                <li>
                  <Link
                    to="/pharmacies/nearby"
                    className="hover:text-teal-700 transition-colors"
                  >
                    Find Nearby Pharmacies
                  </Link>
                </li>
              </ul>
            </div>

            {/* Seller & Partners */}
            <div className="flex flex-col gap-3">
              <h3 className="font-bold text-slate-900 text-sm">
                Seller & Partners
              </h3>

              <ul className="flex flex-col gap-2 text-sm text-slate-600">
                <li>
                  <Link
                    to="/seller/dashboard"
                    className="hover:text-teal-700 transition-colors"
                  >
                    Seller Dashboard
                  </Link>
                </li>

                <li>
                  <Link
                    to="/seller/products"
                    className="hover:text-teal-700 transition-colors"
                  >
                    Product Management
                  </Link>
                </li>

                <li>
                  <Link
                    to="/seller/orders"
                    className="hover:text-teal-700 transition-colors"
                  >
                    Order Management
                  </Link>
                </li>
              </ul>
            </div>

            {/* Clinical Support */}
            <div className="flex flex-col gap-3">
              <h3 className="font-bold text-slate-900 text-sm">
                24/7 Clinical Support
              </h3>

              <p className="text-xs text-slate-600">
                Medical emergency or medicine inquiry? Registered clinical
                pharmacists are standing by.
              </p>

              <a
                href="tel:16247"
                className="text-teal-700 font-bold text-lg hover:underline"
              >
                16247
              </a>

              <span className="text-xs text-slate-500">
                House 42, Road 11, Banani, Dhaka
              </span>
            </div>
          </div>

          {/* Copyright */}
          <div className="pt-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-500">
            <p>DGDA Registration No: DC-DH-2023-8841</p>

            <p>
              © 2026 ShusthoBazaar Healthcare Ltd. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}