// src/pages/CheckEmail.jsx

import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import PageTransition from '../components/PageTransition';
import api from '../api/axios'; // ← use your shared Axios client

function CheckEmail() {
  const location = useLocation();
  const [email] = useState(location.state?.email || '');
  const [status, setStatus] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(() => {
    // Restore cooldown timer if previously set
    const ts = localStorage.getItem('verification_last_sent');
    if (ts) {
      const elapsed = Math.floor((Date.now() - parseInt(ts, 10)) / 1000);
      return Math.max(60 - elapsed, 0);
    }
    return 0;
  });

  useEffect(() => {
    // Clean up any registration flag
    localStorage.removeItem('registeredEmail');
  }, []);

  const resendVerification = async () => {
    setStatus('resending');
    try {
      const { data } = await api.post('/auth/resend-verification', { email });

      // If your API signals failure with `success: false`
      if (data.success === false) {
        setStatus(`error:${data.message}`);
        return;
      }

      // Start cooldown
      localStorage.setItem('verification_last_sent', Date.now().toString());
      setStatus('sent');
      setSecondsLeft(60);
    } catch (err) {
      console.error('Resend error:', err);
      const msg = err.response?.data?.message || 'Server error. Please try again.';
      setStatus(`error:${msg}`);
    }
  };

  useEffect(() => {
    if (secondsLeft > 0) {
      const timer = setTimeout(() => setSecondsLeft(s => s - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [secondsLeft]);

  return (
    <PageTransition>
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-gray-50 to-gray-100 px-4 sm:px-6 lg:px-8">
        <div className="max-w-sm w-full bg-white rounded-xl p-8 text-center">
          <h2 className="text-2xl font-semibold text-gray-900 mb-2">Registration Successful</h2>
          <p className="text-sm text-gray-600">
            A verification email has been sent to <strong className="text-gray-900">{email}</strong>.
            Please check your inbox to complete your registration.
          </p>

          <div className="mt-6">
            {secondsLeft > 0 ? (
              <p className="text-sm text-gray-500">
                You can resend another verification email in {secondsLeft} seconds.
              </p>
            ) : (
              <button
                onClick={resendVerification}
                disabled={status === 'resending'}
                className="w-full py-2.5 px-4 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors duration-150"
              >
                {status === 'resending' ? 'Sending…' : 'Resend Verification Email'}
              </button>
            )}

            {status === 'sent' && (
              <p className="mt-3 text-sm text-emerald-600">
                Verification email sent successfully!
              </p>
            )}
            {status.startsWith('error:') && (
              <p className="mt-3 text-sm text-red-600">
                {status.replace('error:', '')}
              </p>
            )}
          </div>

          <div className="mt-6 text-sm text-gray-600">
            <p>
              Entered the wrong email?{' '}
              <a href="/register" className="text-blue-600 hover:text-blue-700 font-medium">
                Register with a different email
              </a>
            </p>
          </div>
        </div>
      </div>
    </PageTransition>
  );
}

export default CheckEmail;
