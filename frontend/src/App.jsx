import { BrowserRouter as Router, Routes, Route, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';

import NotFound from "./pages/NotFound";

// Core Layout
import NavBar from './components/NavBar';

// General Pages
import Home from './pages/Home';

// Auth Pages
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import TryoutRegister from './pages/TryoutRegister';
import AdminDashboard from './pages/AdminDashboard';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import CheckEmail from './pages/CheckEmail';
import EmailVerificationNotice from './pages/EmailVerificationNotice';
import EmailVerificationSuccess from './pages/EmailVerificationSuccess';
import PaymentSuccess from './pages/PaymentSuccess';
import PaymentCancelled from './pages/PaymentCancelled';

// Protected Route Wrapper
import ProtectedRoute from './components/ProtectedRoute';

function EmailVerificationNoticeWrapper() {
  const location = useLocation();
  const email = location.state?.email;

  return email ? (
    <EmailVerificationNotice email={email} />
  ) : (
    <p>Missing email. Please <a href="/register">register again</a>.</p>
  );
}

function AppWrapper() {
  const location = useLocation();

  return (
    <>
      <NavBar />

      <AnimatePresence mode="wait">
        <Routes location={location} key={location.pathname}>
          {/* Public */}
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password/:token" element={<ResetPassword />} />
          <Route path="/check-email" element={<CheckEmail />} />
          <Route path="/verify-notice" element={<EmailVerificationNoticeWrapper />} />
          <Route path="/email-confirmed" element={<EmailVerificationSuccess />} />

          {/* Payment */}
          <Route path="/payment/success" element={<PaymentSuccess />} />
          <Route path="/payment/cancelled" element={<PaymentCancelled />} />

          {/* Protected */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/tryout"
            element={
              <ProtectedRoute>
                <TryoutRegister />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute requiredRole="admin">
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AnimatePresence>
    </>
  );
}

export default function App() {
  return (
    <Router>
      <AppWrapper />
    </Router>
  );
}
