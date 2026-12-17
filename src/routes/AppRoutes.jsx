
import { BrowserRouter, Routes, Route } from 'react-router-dom';

import CustomerLayout from '../layouts/CustomerLayout';
import SellerLayout from '../layouts/SellerLayout';

import Home from '../pages/customer/Home';
import ProductCatalog from '../pages/customer/ProductCatalog';
import ProductDetails from '../pages/customer/ProductDetails';
import NearbyPharmacies from '../pages/customer/NearbyPharmacies';
import Bundles from '../pages/customer/Bundles';
import Cart from '../pages/customer/Cart';
import Checkout from '../pages/customer/Checkout';
import OrderTracking from '../pages/customer/OrderTracking';
import OrderHistory from '../pages/customer/OrderHistory';
import Invoice from '../pages/customer/Invoice';
import PaymentSandbox from '../pages/customer/PaymentSandbox';
import Login from '../pages/Login';

import SellerDashboard from '../pages/seller/SellerDashboard';
import ProductManagement from '../pages/seller/ProductManagement';
import OrderManagement from '../pages/seller/OrderManagement';
import PrescriptionVerification from '../pages/seller/PrescriptionVerification';
import AdminDashboard from '../pages/AdminDashboard';
import FeedbackCenter from '../pages/customer/FeedbackCenter';
import AdminComplaints from '../pages/AdminComplaints';
import ProtectedRoute from './ProtectedRoute';

import AnalyticsReports from '../pages/admin/AnalyticsReports';
import AdminControlPanel from '../pages/admin/AdminControlPanel';
import RewardsAndDeals from '../pages/customer/RewardsAndDeals';
import MarketingPromos from '../pages/seller/MarketingPromos';

import DoctorsDirectory from '../pages/customer/DoctorsDirectory';
import AppointmentsPage from '../pages/customer/AppointmentsPage';
import DigitalPrescriptionsPage from '../pages/customer/DigitalPrescriptionsPage';
import CampaignsPage from '../pages/customer/CampaignsPage';
import ConsultationRoom from '../pages/shared/ConsultationRoom';
import DoctorLayout from '../layouts/DoctorLayout';
import DoctorDashboard from '../pages/doctor/DoctorDashboard';
import DoctorAvailability from '../pages/doctor/DoctorAvailability';
import DoctorAppointments from '../pages/doctor/DoctorAppointments';
import PharmacyStorefront from '../pages/customer/PharmacyStorefront';
import UrgentBroadcast from '../pages/customer/UrgentBroadcast';
import SellerBroadcasts from '../pages/seller/SellerBroadcasts';
import CampaignDonatePage from '../pages/customer/CampaignDonatePage';

export default function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/admin" element={<ProtectedRoute allowedRoles={['admin']}><AdminDashboard /></ProtectedRoute>} />
        <Route path="/admin/analytics" element={<ProtectedRoute allowedRoles={['admin']}><AnalyticsReports /></ProtectedRoute>} />
        <Route path="/admin/manage" element={<ProtectedRoute allowedRoles={['admin']}><AdminControlPanel /></ProtectedRoute>} />
        <Route path="/admin/complaints" element={<ProtectedRoute allowedRoles={['admin']}><AdminComplaints /></ProtectedRoute>} />
        <Route element={<CustomerLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/products" element={<ProductCatalog />} />
          <Route path="/products/:id" element={<ProductDetails />} />
          <Route path="/pharmacies" element={<NearbyPharmacies />} />
          <Route path="/pharmacies/:id" element={<PharmacyStorefront />} />
          <Route path="/urgent-broadcast" element={<ProtectedRoute allowedRoles={['customer']}><UrgentBroadcast /></ProtectedRoute>} />
          <Route path="/pharmacies/nearby" element={<NearbyPharmacies />} />
          <Route path="/bundles" element={<Bundles />} />
          <Route path="/doctors" element={<DoctorsDirectory />} />
          <Route path="/campaigns" element={<CampaignsPage />} />
          <Route path="/campaigns/:id" element={<CampaignDonatePage />} />
          <Route path="/appointments" element={<ProtectedRoute allowedRoles={['customer']}><AppointmentsPage /></ProtectedRoute>} />
          <Route path="/prescriptions" element={<ProtectedRoute allowedRoles={['customer']}><DigitalPrescriptionsPage /></ProtectedRoute>} />
          <Route path="/consultations/:id" element={<ProtectedRoute allowedRoles={['customer', 'doctor', 'admin']}><ConsultationRoom /></ProtectedRoute>} />
          <Route path="/cart" element={<ProtectedRoute allowedRoles={['customer']}><Cart /></ProtectedRoute>} />
          <Route path="/checkout" element={<ProtectedRoute allowedRoles={['customer']}><Checkout /></ProtectedRoute>} />
          <Route path="/orders" element={<ProtectedRoute allowedRoles={['customer', 'admin']}><OrderHistory /></ProtectedRoute>} />
          <Route path="/orders/:id" element={<ProtectedRoute allowedRoles={['customer', 'admin']}><OrderTracking /></ProtectedRoute>} />
          <Route path="/orders/:id/invoice" element={<ProtectedRoute allowedRoles={['customer', 'admin']}><Invoice /></ProtectedRoute>} />
          <Route path="/rewards" element={<ProtectedRoute allowedRoles={['customer']}><RewardsAndDeals /></ProtectedRoute>} />
          <Route path="/payment" element={<ProtectedRoute allowedRoles={['customer']}><PaymentSandbox /></ProtectedRoute>} />
          <Route path="/feedback" element={<ProtectedRoute allowedRoles={['customer']}><FeedbackCenter /></ProtectedRoute>} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={['doctor']}><DoctorLayout /></ProtectedRoute>}>
          <Route path="/doctor/dashboard" element={<DoctorDashboard />} />
          <Route path="/doctor/availability" element={<DoctorAvailability />} />
          <Route path="/doctor/appointments" element={<DoctorAppointments />} />
        </Route>

        <Route element={<ProtectedRoute allowedRoles={['seller', 'admin']}><SellerLayout /></ProtectedRoute>}>
          <Route path="/seller/dashboard" element={<SellerDashboard />} />
          <Route path="/seller/products" element={<ProductManagement />} />
          <Route path="/seller/orders" element={<OrderManagement />} />
          <Route
            path="/seller/prescriptions"
            element={<PrescriptionVerification />}
          />
          <Route path="/seller/promotions" element={<MarketingPromos />} />
          <Route path="/seller/broadcasts" element={<SellerBroadcasts />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}