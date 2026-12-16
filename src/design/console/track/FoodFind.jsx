/**
 * Finding a food to log, search first (mockup "The Hub and the Old
 * Seams", Logging food, owner's pick 2026-12-09).
 *
 * Classic asks how you want to search before you can search: Meals,
 * Recent, Name and Scan are tabs, and the search box is behind one of
 * them. Here it is one sheet. The search box is at the top and already
 * focused, with Barcode, Photo and Saved meals as three buttons under
 * it. Your recent foods are listed until you type; then it is results.
 * A row is a name and one line. Tapping one hands the food back to
 * NutritionSection, which opens the amount sheet (FoodAdd) for a food
 * with its own numbers and the short form (FoodForm) for anything else.
 *
 * NutritionSection mounts this through its `findView` prop, on a phone,
 * in the new design. The sources are the same as classic's FoodSearch
 * (hooks/useFoodFinder.js); this only draws them.
 */
import { useRef, useState } from 'react';
import { Sheet, Button } from '../ui';
import Icon from '../../../components/Icon';
import CameraScanner from '../../../components/CameraScanner';
import { BrandMark } from '../../../components/food/BrandMark';
import { useFoodFinder } from '../../../hooks/useFoodFinder';
import { useSubscriptionContext } from '../../../context/SubscriptionContext';
import { useAiScanQuota, quotaLine } from '../../../lib/diet/aiScanQuota';
import './food.css';

const int = v => Math.round(parseFloat(v) || 0).toLocaleString('en-GB');
const unitOf = f => (f.serving_unit === 'ml' ? 'ml' : 'g');

function Row({ food, line, onPick, onDelete, mark = false, tag = null }) {
  return (
    <li className="cx-ff-li">
      <button type="button" className="cx-ff-row" onClick={() => onPick(food)}>
        {mark && <BrandMark brand={food.brand} name={food.food_name || food.name} image={food.image} size={36} />}
        <span className="cx-ff-text">
          <b>{food.food_name || food.name || 'Untitled'}{tag}</b>
          <span>{line}</span>
        </span>
        <Icon name="plus" size={16} strokeWidth={1.75} />
      </button>
      {onDelete && (
        <button type="button" className="cx-ff-del" onClick={onDelete} aria-label={`Delete ${food.name}`}>
          <Icon name="trash-2" size={14} strokeWidth={1.75} />
        </button>
      )}
    </li>
  );
}

export default function FoodFind({ onSelectFood, onClose, onOpenModal, savedMeals = [], onDeleteMeal, userId }) {
  const f = useFoodFinder(userId);
  const { hasPro } = useSubscriptionContext();
  const quota = useAiScanQuota(!hasPro);
  // 'list': recent, then results once you type · 'camera' · 'meals'
  const [mode, setMode] = useState('list');
  const [cameraFor, setCameraFor] = useState('barcode');
  const [identifying, setIdentifying] = useState(false);
  const cameraRef = useRef(null);
  const typing = f.query.trim().length >= 2;

  const type = v => { if (mode !== 'list') setMode('list'); f.change(v); };
  const openCamera = kind => { f.clear(); setCameraFor(kind); setMode('camera'); };
  const back = () => { f.setError(''); setMode('list'); };

  const search = (
    <label className="cx-ff-search">
      <Icon name="search" size={16} strokeWidth={1.75} />
      <input type="search" value={f.query} onChange={e => type(e.target.value)} placeholder="Search for a food"
             aria-label="Search for a food" autoComplete="off" enterKeyHint="search" data-testid="food-find-q" />
      {f.query && <button type="button" className="cx-ff-clear" onClick={f.clear} aria-label="Clear the search"><Icon name="x" size={14} strokeWidth={2} /></button>}
    </label>
  );

  const ways = (
    <div className="cx-ff-ways" role="group" aria-label="Other ways to add">
      <button type="button" className={mode === 'camera' && cameraFor === 'barcode' ? 'is-on' : ''} onClick={() => openCamera('barcode')} data-testid="food-find-barcode">
        <Icon name="scan-barcode" size={18} strokeWidth={1.75} /><span>Barcode</span>
      </button>
      <button type="button" className={mode === 'camera' && cameraFor === 'photo' ? 'is-on' : ''} onClick={() => openCamera('photo')} data-testid="food-find-photo">
        <Icon name="camera" size={18} strokeWidth={1.75} /><span>Photo</span>
      </button>
      <button type="button" className={mode === 'meals' ? 'is-on' : ''} onClick={() => { f.clear(); setMode('meals'); }} data-testid="food-find-meals">
        <Icon name="bookmark" size={18} strokeWidth={1.75} /><span>Saved meals{savedMeals.length ? ` · ${savedMeals.length}` : ''}</span>
      </button>
    </div>
  );

  let body;
  if (mode === 'camera') {
    body = (
      <div className="cx-ff-camera">
        <CameraScanner
          ref={cameraRef}
          onBarcode={code => { setMode('list'); f.lookupBarcode(code); }}
          onAIResult={food => onSelectFood(food)}
          onError={msg => f.setError(msg)}
          onQuota={quota.setLeft}
          onFreeLimit={() => onOpenModal?.('paywall:aiScans')}
        />
        <p className="cx-ff-hint">
          {cameraFor === 'barcode'
            ? 'Point at the barcode. It reads on its own.'
            : 'Get the plate or the packet in frame, then tap Identify.'}
        </p>
        <Button variant={cameraFor === 'photo' ? 'primary' : 'secondary'} block disabled={identifying} data-testid="food-find-identify"
                onClick={async () => { setIdentifying(true); try { await cameraRef.current?.identify(); } finally { setIdentifying(false); } }}>
          {identifying ? 'Identifying…' : 'Identify with AI'}
        </Button>
        {quotaLine(quota) && (
          <p className="cx-ff-hint">{quotaLine(quota)} · <button type="button" className="cx-fd-link" onClick={() => onOpenModal?.('paywall:aiScans')}>More with Pro</button></p>
        )}
        {f.error && <p className="cx-ff-error" role="alert">{f.error}</p>}
        <button type="button" className="cx-fd-link cx-ff-back" onClick={back}>Back to search</button>
      </div>
    );
  } else if (mode === 'meals') {
    body = savedMeals.length ? (
      <>
        <h3 className="cx-ff-h">Saved meals</h3>
        <ul className="cx-ff-list" data-testid="food-find-meal-list">
          {savedMeals.map(m => (
            <Row key={m.id} food={m} onPick={onSelectFood} onDelete={onDeleteMeal ? () => onDeleteMeal(m.id) : null}
                 line={`${int(m.calories)} kcal · ${int(m.serving_g)} ${unitOf(m)}`} />
          ))}
        </ul>
      </>
    ) : (
      <p className="cx-ff-empty">No saved meals yet. When you type a food in, &ldquo;Save as a meal&rdquo; keeps it here for one tap next time.</p>
    );
  } else if (!typing) {
    body = f.recent.length ? (
      <>
        <h3 className="cx-ff-h">Recent</h3>
        <ul className="cx-ff-list" data-testid="food-find-recent">
          {f.recent.map((food, i) => (
            <Row key={`${food.food_name}-${i}`} food={food} onPick={onSelectFood}
                 line={`${int(food.calories)} kcal · ${int(food.serving_g)} ${unitOf(food)}${food.brand ? ` · ${food.brand}` : ''}`} />
          ))}
        </ul>
      </>
    ) : (
      <p className="cx-ff-empty">{f.error || 'Type what you ate. The foods you log show up here for next time.'}</p>
    );
  } else {
    body = (
      <>
        <div className="cx-ff-meta">
          <span>{f.loading ? 'Searching…' : f.results.length ? `${f.results.length} found · per 100 g` : ''}</span>
          <label className="cx-ff-community">
            <input type="checkbox" checked={f.community} onChange={f.toggleCommunity} />
            <span>Include foods people typed in</span>
          </label>
        </div>
        {!f.loading && f.error && <p className="cx-ff-error" role="alert">{f.error}</p>}
        {!f.loading && !f.error && f.results.length > 0 && (
          <ul className="cx-ff-list" data-testid="food-find-results">
            {f.results.map((food, i) => (
              <Row key={i} food={food} onPick={onSelectFood} mark
                   tag={food.source === 'community' ? <em className="cx-ff-tag">Added by a user</em> : null}
                   line={`${int(food.calories)} kcal · P ${int(food.protein_g)} g${food.brand ? ` · ${food.brand}` : ''}`} />
            ))}
          </ul>
        )}
        <p className="cx-ff-credit">Food data: Open Food Facts (openfoodfacts.org), CC BY-SA</p>
      </>
    );
  }

  return (
    <Sheet title="Log food" placement="bottom" onClose={onClose} testId="food-find" initialFocus='input[type="search"]'
           footer={(
             <button type="button" className="cx-fd-link cx-ff-type" onClick={() => onSelectFood(null)} data-testid="food-find-type">
               Not here? Type it in
             </button>
           )}>
      <div className="cx-ff">
        {search}
        {ways}
        <div className="cx-ff-body">{body}</div>
      </div>
    </Sheet>
  );
}
