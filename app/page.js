'use client';

import { useRef, useState } from 'react';
import { useSessionId } from '../components/AnonAuthProvider';

const buckets = [
  { minutes: 5, count: 18 },
  { minutes: 10, count: 43 },
  { minutes: 15, count: 91 },
  { minutes: 30, count: 237 }
];

const demoItems = [
  { id: 1, label: 'BBQ', minutes: 2, emoji: '♨️' },
  { id: 2, label: 'Chair', minutes: 3, emoji: '🪑' },
  { id: 3, label: 'Bike', minutes: 4, emoji: '🚲' },
  { id: 4, label: 'Lamp', minutes: 4, emoji: '💡' },
  { id: 5, label: 'Books', minutes: 5, emoji: '📚' },
  { id: 6, label: 'Desk', minutes: 5, emoji: '🗄️' }
];

export default function Home() {
  const inputRef = useRef(null);
  const sessionId = useSessionId();
  const [tab, setTab] = useState('give');
  const [photos, setPhotos] = useState([]);
  const [bucket, setBucket] = useState(null);
  const [selected, setSelected] = useState(null);
  const [claimed, setClaimed] = useState(false);

  function capture(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    // owner_session_id is the anonymous Supabase auth user id (V0 session id)
    setPhotos((current) => [{ url, id: crypto.randomUUID(), owner_session_id: sessionId }, ...current]);
    event.target.value = '';
  }

  function showFind() {
    setTab('find');
    setBucket(null);
    setSelected(null);
    setClaimed(false);
  }

  return (
    <main className="appShell">
      {tab === 'give' ? (
        <section className="cameraScreen">
          <div className="brand">letgo</div>
          <div className="cameraCopy">
            <span>GIVE</span>
            <h1>Take a photo.</h1>
            <p>That’s it.</p>
          </div>

          {photos.length > 0 && (
            <div className="recentStrip" aria-label="Recently captured items">
              {photos.slice(0, 4).map((photo) => (
                <img src={photo.url} alt="Recently captured giveaway item" key={photo.id} />
              ))}
            </div>
          )}

          <input
            ref={inputRef}
            className="hiddenInput"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={capture}
          />
          <button className="shutter" aria-label="Take giveaway photo" onClick={() => inputRef.current?.click()}>
            <span />
          </button>
          <div className="captureStatus">{photos.length ? `${photos.length} item${photos.length === 1 ? '' : 's'} added` : 'No forms. No typing.'}</div>
        </section>
      ) : (
        <section className="findScreen">
          {!bucket && !selected && (
            <>
              <div className="eyebrow">NEAR YOU</div>
              <h1>How far would you go?</h1>
              <div className="bucketList">
                {buckets.map((item) => (
                  <button key={item.minutes} className="bucket" onClick={() => setBucket(item.minutes)}>
                    <strong>≤ {item.minutes} min</strong>
                    <span>{item.count} things</span>
                    <b>›</b>
                  </button>
                ))}
              </div>
            </>
          )}

          {bucket && !selected && (
            <>
              <button className="back" onClick={() => setBucket(null)}>‹ Near you</button>
              <div className="eyebrow">≤ {bucket} MINUTES</div>
              <h1>Free nearby.</h1>
              <div className="itemGrid">
                {demoItems.filter((item) => item.minutes <= bucket).map((item) => (
                  <button className="itemCard" key={item.id} onClick={() => setSelected(item)}>
                    <div className="placeholder">{item.emoji}</div>
                    <div><strong>{item.label}</strong><span>{item.minutes} min</span></div>
                  </button>
                ))}
              </div>
            </>
          )}

          {selected && (
            <>
              <button className="back" onClick={() => { setSelected(null); setClaimed(false); }}>‹ Back</button>
              <div className="heroItem">{selected.emoji}</div>
              <div className="itemDetail">
                <div className="eyebrow">{selected.minutes} MIN AWAY</div>
                <h1>{selected.label}</h1>
                <div className="approxMap"><span>Approximate location</span><div className="mapDot" /></div>
                <button className={claimed ? 'claim claimed' : 'claim'} onClick={() => setClaimed(true)}>
                  {claimed ? 'CLAIMED' : 'CLAIM'}
                </button>
                {claimed && <p className="claimNote">It’s yours for now. Pickup details come next.</p>}
              </div>
            </>
          )}
        </section>
      )}

      <nav className="bottomNav">
        <button className={tab === 'give' ? 'active' : ''} onClick={() => setTab('give')}><span>●</span>Give</button>
        <button className={tab === 'find' ? 'active' : ''} onClick={showFind}><span>⌖</span>Find</button>
      </nav>
    </main>
  );
}
