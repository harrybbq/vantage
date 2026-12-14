/**
 * Console Shop: Track's Rewards tab. Classic's ShopSection keeps every
 * write (the coin path, the price checks, delete with Undo, the add and
 * edit forms); the new design hands it its own page, Rewards (mockup
 * "The Hub and the Old Seams", Rewards A): what you can get now, what
 * you are saving for, and bought folded away.
 *
 * The wrapper is display: contents (sweep.css), so the classic
 * section keeps its own `.section` offsets.
 */
import ShopSection from '../../../components/ShopSection';
import Rewards from './Rewards';

export default function ConsoleShop({ S, update, onOpenModal, onShowCoinToast }) {
  return (
    <div className="cx-sweep-scope cx-sweep-shop">
      <ShopSection S={S} update={update} active onOpenModal={onOpenModal} onShowCoinToast={onShowCoinToast} view={Rewards} />
    </div>
  );
}
