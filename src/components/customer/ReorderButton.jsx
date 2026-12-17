import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, RotateCcw } from 'lucide-react';
import { useCart } from '../../context/cartState';

const VARIANTS = {
  primary: 'bg-teal-700 text-white hover:bg-teal-800',
  outline: 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
};

export default function ReorderButton({ orderId, variant = 'outline' }) {
  const { reorderFromOrder } = useCart();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleReorder = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await reorderFromOrder(orderId);
      if (result.added.length === 0) {
        setError('None of the items in this order are available right now.');
        return;
      }
      navigate('/cart', {
        state: { reorderNotice: { orderId, added: result.added, skipped: result.skipped, partial: result.partial } },
      });
    } catch (requestError) {
      setError(requestError.message || 'Could not reorder. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleReorder}
        disabled={busy}
        className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant]}`}
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
        {busy ? 'Adding to cart…' : 'Reorder'}
      </button>
      {error && <p role="alert" className="max-w-xs text-xs text-rose-700">{error}</p>}
    </div>
  );
}
