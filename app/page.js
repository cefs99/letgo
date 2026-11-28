'use client';

import { useRef, useState } from 'react';
import { useSessionId } from '../components/AnonAuthProvider';
import { createClient } from '../lib/supabase/client';
import { uuid } from '../lib/uuid';
import { coarsenPosition } from '../lib/location';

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

function getPosition() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve(null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lon: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 0 },
    );
  });
}

export default function Home() {
  const inputRef = useRef(null);
  const sessionId = useSessionId();
  const [tab, setTab] = useState('give');
  const [photos, setPhotos] = useState([]);
  const [bucket, setBucket] = useState(null);
  const [selected, setSelected] = useState(null);
  const [claimed, setClaimed] = useState(false);

  async function capture(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const localUrl = URL.createObjectURL(file);
    const tempId = uuid();
    // Owner id is the anonymous Supabase auth user id (V0 session id).
    const ownerId = sessionId ?? (typeof window !== 'undefined' ? localStorage.getItem('letgo.sessionId') : null) ?? 'pending-session';
    // Show photo immediately in the recent strip — publishing must not wait for AI.
    setPhotos((current) => [{ url: localUrl, id: tempId, status: 'uploading', owner_session_id: ownerId }, ...current]);
    event.target.value = '';

    // Geolocation in parallel — never blocks the strip, never shown in UI.
    // Coarsened before storage (location-privacy: 3 decimals ~100 m).
    const geoPromise = getPosition();

    // Background upload + insert — UI is already updated, item becomes AVAILABLE
    // as soon as this finishes.
    try {
      const geo = await geoPromise;
      const supabase = createClient();

      // Re-read the actual anon id in case sessionId raced (fallback to storage)
      let resolvedOwnerId = ownerId;
      if (ownerId === 'pending-session') {
        try {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.user?.id) resolvedOwnerId = session.user.id;
        } catch {}
      }

      const ext = (file.type.split('/')[1] || 'jpg').split(';')[0].replace(/[^a-z0-9]/gi, '') || 'jpg';
      const storagePath = `${resolvedOwnerId}/${tempId}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('item-photos')
        .upload(storagePath, file, { upsert: false, contentType: file.type || 'image/jpeg' });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from('item-photos').getPublicUrl(storagePath);

      // Location-privacy: coarsen to 100 m BEFORE storage. Only the coarsened
      // point is ever stored/returned; exact coords are never persisted or
      // exposed. When geolocation is denied they stay null and the item still
      // publishes (see 002_allow_null_coords.sql).
      const coarse = coarsenPosition(geo);
      const { error: insertError } = await supabase.from('items').insert([
        {
          owner_session_id: resolvedOwnerId,
          image_url: publicUrl,
          approx_lat: coarse.lat,
          approx_lon: coarse.lon,
          status: 'AVAILABLE',
          // pickup_note stays null, ai_metadata stays null — no AI in this prompt
          // No field exposes exact coordinates to other users (V0 has no exact pickup).
        },
      ]);

      if (insertError) throw insertError;

      setPhotos((current) =>
        current.map((p) => (p.id === tempId ? { ...p, url: publicUrl, status: 'available', owner_session_id: resolvedOwnerId } : p)),
      );
    } catch (err) {
      // Upload/insert failed — keep the photo visible and mark failed, but never show coords.
      // eslint-disable-next-line no-console
      console.warn('[give] publish failed', err?.message ?? err);
      setPhotos((current) => current.map((p) => (p.id === tempId ? { ...p, status: 'failed', error: err?.message ?? String(err) } : p)));
    }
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
