import { Link } from 'react-router-dom';

function PaymentCancelled() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 px-4 sm:px-6 lg:px-8">
      <div className="max-w-sm w-full bg-white rounded-xl p-8 text-center">
        <h1 className="text-2xl font-semibold text-gray-900 mb-2">Payment Cancelled</h1>
        <p className="text-sm text-gray-600">
          You were not charged. You can try again at any time.
        </p>
        <Link
          to="/tryout"
          className="mt-6 inline-block w-full py-2.5 px-4 rounded-lg text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 transition-colors duration-150"
        >
          Try Again
        </Link>
      </div>
    </div>
  );
}

export default PaymentCancelled;
