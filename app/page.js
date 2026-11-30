'use client';

import { useRef, useState, useEffect, useMemo } from 'react';
import { useSessionId } from '../components/AnonAuthProvider';
import { createClient } from '../lib/supabase/client';
import { uuid } from '../lib/uuid';
import { coarsenPosition } from '../lib/location';
import { ensureAnonSession } from '../lib/supabase/session';
import { getAuthHeaders } from '../lib/supabase/auth-client';

function getPosition() {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ position: null, error: 'unavailable', message: 'Location is not available on this device.' });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ position: { lat: pos.coords.latitude, lon: pos.coords.longitude }, error: null, message: null }),
      (err) => {
        const code = err?.code;
        if (code === 1) {
          resolve({ position: null, error: 'denied', message: 'Location permission denied. Turn it on in Settings so nearby items can sort by distance — you can still list without it.' });
        } else if (code === 2) {
          resolve({ position: null, error: 'unavailable', message: 'Position unavailable right now. You can still list without it and try again in a moment.' });
        } else {
          resolve({ position: null, error: 'timeout', message: 'Location timed out. You can still list without it.' });
        }
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 0 },
    );
  });
}

const BANDS = [5, 10, 15, 30];

// Distance-to-time approximation (NOT a routing provider).
// We have no routing engine in V0, so we estimate straight-line
// haversine distance and assume a walking speed of 5 km/h
// (83 m/min => minutes ≈ km * 12). This is a rough placeholder
// for banding only — it never equals a measured travel time.
// Every label that uses it says "about ..." and the UI never
// presents it as a routed ETA. Revisit when a routing provider lands.
function haversineKm(lat1, lon1, lat2, lon2) {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6371 * c;
}

function approxMinutesFromKm(km) {
  if (km == null || !Number.isFinite(km)) return null;
  return km * 12; // 5 km/h
}

function bandForMinutes(minutes) {
  if (minutes == null) return 30; // no finder loc or no item loc → widest band
  if (minutes <= 5) return 5;
  if (minutes <= 10) return 10;
  if (minutes <= 15) return 15;
  return 30; // >15 clamped to 30 so distant items still land in a band
}

export default function Home() {
  const inputRef = useRef(null);
  const sessionId = useSessionId();
  const [tab, setTab] = useState('give');
  const [photos, setPhotos] = useState([]);
  const [bucket, setBucket] = useState(null);
  const [selected, setSelected] = useState(null);
  const [claimed, setClaimed] = useState(false);
  const [claimPending, setClaimPending] = useState(false);
  const [claimResult, setClaimResult] = useState(null);
  const [claimError, setClaimError] = useState(null);
  const [findItems, setFindItems] = useState([]);
  const [findLoading, setFindLoading] = useState(false);
  const [findError, setFindError] = useState(null);
  const [finderLoc, setFinderLoc] = useState(null);
  const [myClaimed, setMyClaimed] = useState([]);
  const [myLoading, setMyLoading] = useState(false);
  const [pickupPendingId, setPickupPendingId] = useState(null);
  const [pickupMessage, setPickupMessage] = useState(null);
  const [geoMessage, setGeoMessage] = useState(null);
  const [cameraMessage, setCameraMessage] = useState(null);
  const [wantCount, setWantCount] = useState(0);
  const [hasWanted, setHasWanted] = useState(false);
  const [wantPending, setWantPending] = useState(false);
  const [wanterMeta, setWanterMeta] = useState({ isGiver: false, isClaimer: false });
  const [withdrawPendingId, setWithdrawPendingId] = useState(null);
  const [withdrawError, setWithdrawError] = useState(null);
  const [unclaimPending, setUnclaimPending] = useState(false);
  const [unclaimError, setUnclaimError] = useState(null);
  const [meCounts, setMeCounts] = useState(null);
  const [meLoading, setMeLoading] = useState(false);
  const [meError, setMeError] = useState(null);
  const [meCategory, setMeCategory] = useState(null);
  const [meItems, setMeItems] = useState([]);
  const [meItemsLoading, setMeItemsLoading] = useState(false);

  async function loadMeItems(category) {
    if (!sessionId || !category) return;
    setMeCategory(category);
    setMeItemsLoading(true);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/me/items?category=${encodeURIComponent(category)}`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'failed');
      setMeItems(json.items || []);
    } catch (e) {
      setMeError(e.message ?? String(e));
    } finally {
      setMeItemsLoading(false);
    }
  }

  async function loadMe() {
    if (!sessionId) return;
    setMeLoading(true);
    setMeError(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/me`, { headers });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'failed');
      setMeCounts(json);
    } catch (e) {
      setMeError(e.message ?? String(e));
    } finally {
      setMeLoading(false);
    }
  }

  async function loadFind() {
    setFindLoading(true);
    setFindError(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('items')
        .select('id,image_url,created_at,approx_lat,approx_lon,status,ai_metadata')
        .in('status', ['AVAILABLE', 'CLAIMED'])
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      const result = await getPosition();
      const loc = result.position;
      setFinderLoc(loc);
      if (result.error) {
        setGeoMessage(result.message);
      } else {
        setGeoMessage(null);
      }
      // One extra read for is_my_claim / is_my_item via server route (no raw ids).
      let isMyClaimMap = {};
      let isMyItemMap = {};
      try {
        const allIds = (data || []).map((i) => i.id);
        if (allIds.length) {
          const headers = await getAuthHeaders();
          const res = await fetch(`/api/items/claim-status?ids=${allIds.map(encodeURIComponent).join(',')}`, { headers });
          const json = await res.json().catch(() => ({ map: {}, my_item: {} }));
          isMyClaimMap = json.map || {};
          isMyItemMap = json.my_item || {};
        }
      } catch {
        isMyClaimMap = {};
        isMyItemMap = {};
      }
      const enriched = (data || []).map((item) => {
        let km = null;
        let approxMin = null;
        if (loc && item.approx_lat != null && item.approx_lon != null) {
          km = haversineKm(loc.lat, loc.lon, item.approx_lat, item.approx_lon);
          approxMin = approxMinutesFromKm(km);
        }
        const itemBand = bandForMinutes(approxMin);
        const isMyClaim = !!isMyClaimMap[item.id];
        const isMyItem = !!isMyItemMap[item.id];
        return { ...item, _km: km, _approxMin: approxMin, _band: itemBand, approxMinutes: approxMin, band: itemBand, is_my_claim: isMyClaim, is_my_item: isMyItem };
      });
      setFindItems(enriched);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[find] load failed', err?.message ?? err);
      setFindError(err?.message ?? String(err));
    } finally {
      setFindLoading(false);
    }
  }

  async function loadMyClaimed() {
    if (!sessionId) {
      setMyClaimed([]);
      return;
    }
    setMyLoading(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('items')
        .select('id,owner_session_id,image_url,created_at,status')
        .eq('owner_session_id', sessionId)
        .eq('status', 'CLAIMED')
        .order('created_at', { ascending: false })
        .limit(20);
      if (error) throw error;
      setMyClaimed(data || []);
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[give] my claimed load failed', err?.message ?? err);
    } finally {
      setMyLoading(false);
    }
  }

  useEffect(() => {
    if (tab === 'find') loadFind();
    if (tab === 'give') loadMyClaimed();
    if (tab === 'me') loadMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (sessionId && tab === 'give') loadMyClaimed();
    if (sessionId && tab === 'me') loadMe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, tab]);

  useEffect(() => {
    const id = selected?.id;
    if (!id) return;
    let cancelled = false;
    getAuthHeaders().then((headers) =>
      fetch(`/api/items/${id}/want`, { headers }),
    ).then((r) => r.json()).then((j) => {
        if (cancelled) return;
        setWantCount(j.count ?? 0);
        setHasWanted(!!j.has_wanted);
        setWanterMeta({
          isGiver: !!j.is_giver,
          isClaimer: !!j.is_my_claim,
        });
        setSelected((cur) => (cur && cur.id === id ? { ...cur, is_my_claim: !!j.is_my_claim } : cur));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [selected?.id, sessionId]);

  async function handleMarkPickedUp(itemId) {
    if (!sessionId) {
      setPickupMessage('Still preparing your session — try again in a moment.');
      return;
    }
    setPickupPendingId(itemId);
    setPickupMessage(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/items/${itemId}/picked-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ owner_session_id: sessionId }),
      });
      const json = await res.json().catch(() => ({}));
      if (json.status === 'picked_up') {
        setMyClaimed((cur) => cur.filter((it) => it.id !== itemId));
        setPickupMessage('Marked as picked up — it has left inventory.');
        // Also ensure Find never shows it (it never queried beyond AVAILABLE).
        setFindItems((cur) => cur.filter((it) => it.id !== itemId));
      } else if (json.status === 'not_owner') {
        setPickupMessage('Only the giver can mark this as picked up.');
      } else if (json.status === 'invalid_transition') {
        setPickupMessage('Invalid transition — only a CLAIMED item can be marked picked up.');
      } else if (json.status === 'not_found') {
        setPickupMessage('Item not found.');
      } else {
        setPickupMessage(json.error || 'Could not mark as picked up.');
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[picked-up] failed', err?.message ?? err);
      setPickupMessage(err?.message ?? 'Could not mark as picked up.');
    } finally {
      setPickupPendingId(null);
    }
  }

  const bucketCounts = useMemo(() => {
    const counts = {};
    BANDS.forEach((b) => (counts[b] = 0));
    findItems.forEach((it) => {
      const b = it._band ?? bandForMinutes(it._approxMin);
      counts[b] = (counts[b] || 0) + 1;
    });
    // Cumulative? Spec says bucket counts come from live query — show items
    // whose band <= selected band? But simplest is per-band count.
    // We also support "≤" semantics on selection: grid shows all items with
    // _band <= selected band.
    return counts;
  }, [findItems, finderLoc]);

  const itemsForBucket = useMemo(() => {
    if (!bucket) return [];
    return findItems.filter((it) => (it._band ?? bandForMinutes(it._approxMin)) <= bucket);
  }, [findItems, bucket]);

  async function capture(event) {
    const file = event.target.files?.[0];
    if (!file) {
      setCameraMessage('Camera is unavailable. Allow camera access in Settings → Privacy → Camera and try again.');
      event.target.value = '';
      return;
    }
    setCameraMessage(null);
    let localUrl;
    try {
      localUrl = URL.createObjectURL(file);
    } catch {
      setCameraMessage('Couldn’t preview that photo. Try a different picture.');
      return;
    }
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
      const geoResult = await geoPromise;
      const geo = geoResult.position;
      if (geoResult.error) {
        // Human-readable geolocation hint — never a blank screen or crash.
        setGeoMessage(geoResult.message);
      } else {
        setGeoMessage(null);
      }
      const supabase = createClient();

      // Ensure a real owner id — never publish as 'pending-session' (would orphan the row).
      let resolvedOwnerId = ownerId;
      if (resolvedOwnerId === 'pending-session' || resolvedOwnerId === null) {
        try {
          const { userId } = await ensureAnonSession();
          if (userId) resolvedOwnerId = userId;
        } catch {}
      }
      if (!resolvedOwnerId || resolvedOwnerId === 'pending-session') {
        throw new Error('Session not ready yet — wait a moment and try again.');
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
      const { data: inserted, error: insertError } = await supabase
        .from('items')
        .insert([
          {
            owner_session_id: resolvedOwnerId,
            image_url: publicUrl,
            approx_lat: coarse.lat,
            approx_lon: coarse.lon,
            status: 'AVAILABLE',
            // pickup_note stays null, ai_metadata stays null until enrich fills it
            // No field exposes exact coordinates to other users (V0 has no exact pickup).
          },
        ])
        .select('id')
        .single();

      if (insertError) throw insertError;

      // Fire-and-forget AI enrichment — publishing must never wait for it.
      // Giver sees nothing on failure; item stays AVAILABLE with empty ai_metadata.
      try {
        getAuthHeaders().then((headers) =>
          fetch(`/api/items/${inserted.id}/enrich`, { method: 'POST', headers }),
        ).catch(() => {});
      } catch {
        // Intentionally silent — enrichment is non-blocking.
      }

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
    setClaimResult(null);
    setClaimError(null);
    setWantCount(0);
    setHasWanted(false);
  }

  async function handleClaim() {
    if (!selected) return;
    const claimerId = sessionId ?? (typeof window !== 'undefined' ? localStorage.getItem('letgo.sessionId') : null);
    if (!claimerId) {
      setClaimError('Still preparing your session — try again in a moment.');
      return;
    }
    setClaimPending(true);
    setClaimError(null);
    setClaimResult(null);
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/items/${selected.id}/claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify({ claimer_session_id: claimerId }),
      });
      const json = await res.json().catch(() => ({}));
      // Server decides — client never flips to CLAIMED on its own.
      if (json.status === 'claimed') {
        setClaimed(true);
        setClaimResult('claimed');
        // Keep the row in Find as CLAIMED (visible with badge) — do not remove.
        setFindItems((cur) =>
          cur.map((it) => (it.id === selected.id ? { ...it, status: 'CLAIMED' } : it)),
        );
        setSelected((cur) => (cur ? { ...cur, status: 'CLAIMED' } : cur));
      } else if (json.status === 'already_claimed') {
        setClaimed(false);
        setClaimResult('already_claimed');
        setClaimError('Already claimed — someone grabbed it first.');
        // Refresh status to CLAIMED but keep it visible with badge.
        setFindItems((cur) =>
          cur.map((it) => (it.id === selected.id ? { ...it, status: 'CLAIMED' } : it)),
        );
        setSelected((cur) => (cur ? { ...cur, status: 'CLAIMED' } : cur));
      } else if (json.status === 'not_found') {
        setClaimError('Item not found — it may have been removed.');
        setFindItems((cur) => cur.filter((it) => it.id !== selected.id));
      } else {
        setClaimError(json.error || 'Claim failed — try again.');
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[claim] failed', err?.message ?? err);
      setClaimError(err?.message ?? 'Claim failed. Check connection and retry.');
    } finally {
      setClaimPending(false);
    }
  }

  async function handleWant() {
    if (!selected) return;
    const wanterId = sessionId ?? (typeof window !== 'undefined' ? localStorage.getItem('letgo.sessionId') : null);
    if (!wanterId) {
      setClaimError('Still preparing your session — try again.');
      return;
    }
    setWantPending(true);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/items/${selected.id}/want`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ wanter_session_id: wanterId }),
      });
      const json = await res.json().catch(() => ({}));
      if (json.status === 'wanted') {
        setHasWanted(true);
        setWantCount(json.want_count ?? wantCount + 1);
      } else if (json.status === 'already_wanted') {
        setHasWanted(true);
        setWantCount(json.want_count ?? wantCount);
      } else {
        setClaimError(json.error || 'Could not record want.');
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[want] failed', err?.message ?? err);
      setClaimError(err?.message ?? 'Could not record want.');
    } finally {
      setWantPending(false);
    }
  }

  async function handleWithdraw(itemId) {
    const ownerId = sessionId ?? (typeof window !== 'undefined' ? localStorage.getItem('letgo.sessionId') : null);
    if (!ownerId) {
      setWithdrawError('Still preparing your session — try again.');
      return;
    }
    setWithdrawPendingId(itemId);
    setWithdrawError(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/items/${itemId}/withdraw`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ owner_session_id: ownerId }),
      });
      const json = await res.json().catch(() => ({}));
      if (json.status === 'withdrawn') {
        // Optimistic removal from Find; row + photo deleted server-side.
        setFindItems((cur) => cur.filter((it) => it.id !== itemId));
        if (selected?.id === itemId) {
          setSelected(null);
          setClaimed(false);
          setClaimResult(null);
          setClaimError(null);
          setWantCount(0);
          setHasWanted(false);
        }
      } else if (json.status === 'not_owner') {
        setWithdrawError('Only the giver can withdraw this item.');
      } else if (json.status === 'invalid_transition') {
        // W2: item already CLAIMED — show hint and refresh status so Give shows "Mark as picked up".
        setWithdrawError("This item is already claimed — you can't withdraw it.");
        setFindItems((cur) => cur.map((it) => (it.id === itemId ? { ...it, status: 'CLAIMED' } : it)));
        if (selected?.id === itemId) setSelected((cur) => (cur ? { ...cur, status: 'CLAIMED' } : cur));
        loadMyClaimed();
      } else if (json.status === 'not_found') {
        setWithdrawError('Item not found — it may have been removed.');
        setFindItems((cur) => cur.filter((it) => it.id !== itemId));
      } else {
        setWithdrawError(json.error || 'Could not withdraw the item.');
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[withdraw] failed', err?.message ?? err);
      setWithdrawError(err?.message ?? 'Could not withdraw the item.');
    } finally {
      setWithdrawPendingId(null);
    }
  }

  async function handleUnclaim() {
    if (!selected) return;
    const claimerId = sessionId ?? (typeof window !== 'undefined' ? localStorage.getItem('letgo.sessionId') : null);
    if (!claimerId) {
      setUnclaimError('Still preparing your session — try again.');
      return;
    }
    setUnclaimPending(true);
    setUnclaimError(null);
    try {
      const authHeaders = await getAuthHeaders();
      const res = await fetch(`/api/items/${selected.id}/unclaim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ claimer_session_id: claimerId }),
      });
      const json = await res.json().catch(() => ({}));
      if (json.status === 'unclaimed') {
        setSelected((cur) => (cur ? { ...cur, status: 'AVAILABLE' } : cur));
        setClaimed(false);
        setClaimResult(null);
        setClaimError(null);
        setFindItems((cur) => cur.map((it) => (it.id === selected.id ? { ...it, status: 'AVAILABLE' } : it)));
        setWanterMeta((m) => ({ ...m, isClaimer: false }));
        setWantCount(0);
        setHasWanted(false);
      } else if (json.status === 'not_claimer') {
        setUnclaimError('Only the claimer can release this claim.');
      } else if (json.status === 'invalid_transition') {
        setUnclaimError('Only a CLAIMED item can be unclaimed.');
      } else if (json.status === 'not_found') {
        setUnclaimError('Item not found.');
      } else {
        setUnclaimError(json.error || 'Could not unclaim.');
      }
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[unclaim] failed', err?.message ?? err);
      setUnclaimError(err?.message ?? 'Could not unclaim.');
    } finally {
      setUnclaimPending(false);
    }
  }

  return (
    <main className="appShell">
      {tab === 'give' ? (
        <section className="cameraScreen">
          <div className="sharedHead">
            <div className="brand">letgo</div>
            <div className="lines">
              <div style={{ fontSize: 14, fontWeight: 700, color: '#e9e6dd', whiteSpace: 'nowrap' }}>Give more. Waste less.</div>
              <div style={{ fontSize: 12, opacity: 0.6, color: '#d8d5cc', whiteSpace: 'nowrap' }}>Including your time.</div>
            </div>
          </div>
          <div className="cameraCopy" style={{ width: '100%' }}>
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
          <button className="shutter" aria-label="Take giveaway photo" onClick={() => {
            try {
              inputRef.current?.click();
            } catch (err) {
              // eslint-disable-next-line no-console
              console.warn('[camera] open failed', err);
              setCameraMessage('Camera is unavailable. Allow camera access in Settings → Privacy → Camera and try again.');
            }
          }}>
            <span />
          </button>
          <div className="captureStatus">{photos.length ? `${photos.length} item${photos.length === 1 ? '' : 's'} added` : 'No forms. No typing.'}</div>
          {geoMessage ? <p style={{ opacity: 0.75, fontSize: 12, textAlign: 'center', marginTop: 8, lineHeight: 1.4 }}>{geoMessage}</p> : null}
          {cameraMessage ? <p style={{ opacity: 0.75, fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 1.4, color: '#ffd9d9' }}>{cameraMessage}</p> : null}
          {myLoading ? (
            <p style={{ opacity: 0.6, fontSize: 13, marginTop: 12 }}>Checking pickups…</p>
          ) : myClaimed.length > 0 ? (
            <div style={{ width: '100%', maxWidth: 360, marginTop: 18, textAlign: 'left' }}>
              <div style={{ fontSize: 12, letterSpacing: 2, fontWeight: 800, opacity: 0.55, marginBottom: 10 }}>PICKED UP? MARK IT DONE</div>
              {myClaimed.map((it) => (
                <div
                  key={it.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    background: 'rgba(255,255,255,0.08)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: 16,
                    padding: 10,
                    marginBottom: 10,
                  }}
                >
                  <img
                    src={it.image_url}
                    alt="Claimed item"
                    style={{ width: 52, height: 52, borderRadius: 12, objectFit: 'cover' }}
                  />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 700 }}>Status: {it.status}</div>
                    <div style={{ fontSize: 12, opacity: 0.6 }}>Claimed — waiting for pickup</div>
                  </div>
                  <button
                    onClick={() => handleMarkPickedUp(it.id)}
                    disabled={pickupPendingId === it.id}
                    style={{
                      border: 0,
                      borderRadius: 999,
                      background: pickupPendingId === it.id ? 'rgba(255,255,255,0.35)' : '#fff',
                      color: '#111',
                      fontWeight: 800,
                      fontSize: 13,
                      padding: '9px 14px',
                      cursor: pickupPendingId === it.id ? 'default' : 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {pickupPendingId === it.id ? '…' : 'Mark as picked up'}
                  </button>
                </div>
              ))}
              {pickupMessage ? <p style={{ fontSize: 13, opacity: 0.85, marginTop: 6 }}>{pickupMessage}</p> : null}
            </div>
          ) : pickupMessage ? (
            <p style={{ fontSize: 13, opacity: 0.85, marginTop: 10 }}>{pickupMessage}</p>
          ) : null}
        </section>
      ) : tab === 'me' ? (
        <section className="cameraScreen">
          <div className="sharedHead">
            <div className="brand">letgo</div>
            <div className="lines">
              <div style={{ fontSize: 14, fontWeight: 700, color: '#e9e6dd', whiteSpace: 'nowrap' }}>Give more. Waste less.</div>
              <div style={{ fontSize: 12, opacity: 0.6, color: '#d8d5cc', whiteSpace: 'nowrap' }}>Including your time.</div>
            </div>
          </div>
          <div className="cameraCopy" style={{ textAlign: 'left', width: '100%', maxWidth: 360, marginTop: 0 }}>
            <h1 style={{ fontSize: 28, margin: 0 }}>Your activity.</h1>
          </div>
          {meLoading ? (
            <p style={{ opacity: 0.6, marginTop: 16 }}>Loading your activity…</p>
          ) : meError ? (
            <p style={{ opacity: 0.75, marginTop: 16 }}>{meError}</p>
          ) : meCounts ? (
            meCategory ? (
              <div style={{ width: '100%', maxWidth: 360, marginTop: 16, textAlign: 'left' }}>
                <button onClick={() => setMeCategory(null)} style={{ border: 0, background: 'transparent', color: '#fff', fontWeight: 700, marginBottom: 12, cursor: 'pointer', opacity: 0.85 }}>‹ Back to Me</button>
                <div style={{ fontSize: 12, letterSpacing: 2, fontWeight: 800, opacity: 0.55, textTransform: 'uppercase' }}>{meCategory}</div>
                {meItemsLoading ? <p style={{ opacity: 0.6, marginTop: 12 }}>Loading…</p> : meItems.length === 0 ? (
                  <p style={{ marginTop: 16, opacity: 0.7 }}>No items in this category.</p>
                ) : (
                  <div className="itemGrid" style={{ marginTop: 16 }}>
                    {meItems.map((item) => {
                      const isClaimed = item.status === 'CLAIMED';
                      const _band = (() => {
                        if (finderLoc && item.approx_lat != null && item.approx_lon != null) {
                          const km = haversineKm(finderLoc.lat, finderLoc.lon, item.approx_lat, item.approx_lon);
                          return bandForMinutes(approxMinutesFromKm(km));
                        }
                        return 30;
                      })();
                      return (
                        <button key={item.id} className="itemCard" onClick={() => setSelected({ ...item, _band })} style={{ opacity: isClaimed ? 0.72 : 1 }}>
                          <div style={{ aspectRatio: '1 / 1', borderRadius: 20, background: '#e6e2d9', overflow: 'hidden', position: 'relative' }}>
                            <img src={item.image_url} alt="Item" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                            {isClaimed ? <span style={{ position: 'absolute', top: 8, left: 8, background: '#111', color: '#fff', fontSize: 11, fontWeight: 800, padding: '4px 8px', borderRadius: 999 }}>{item.is_my_claim ? 'Claimed by You' : 'Claimed'}</span> : null}
                          </div>
                          <div><span>about ≤{_band} min away</span></div>
                          {item.want_count > 0 ? <div style={{ fontSize: 11, opacity: 0.6 }}>{item.want_count} want{item.want_count === 1 ? '' : 's'}</div> : null}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
            <div style={{ width: '100%', maxWidth: 360, marginTop: 16, textAlign: 'left' }}>
              <div style={{ fontSize: 12, letterSpacing: 2, fontWeight: 800, opacity: 0.55, marginBottom: 10 }}>Giving</div>
              <div style={{ display: 'grid', gap: 8, marginBottom: 10 }}>
                {[['Items posted','my_given_total'],['Claimed by others','my_given_claimed'],['Picked up','my_given_picked_up'],['Wanted by others','my_given_wanted']].map(([label,key]) => (
                  <button key={key} onClick={() => loadMeItems(key)} style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 16, padding: '8px 10px', border: '1px solid rgba(255,255,255,0.12)', display: 'flex', justifyContent: 'space-between', color: '#fff', cursor: 'pointer', textAlign: 'left', width: '100%' }}><span>{label}</span><strong>{meCounts[key]}</strong></button>
                ))}
              </div>
              <div style={{ fontSize: 12, letterSpacing: 2, fontWeight: 800, opacity: 0.55, marginBottom: 10 }}>Findings</div>
              <div style={{ display: 'grid', gap: 8 }}>
                {[['Items claimed','my_find_claimed'],['Items picked up','my_find_picked_up'],['Items wanted','my_find_wanted']].map(([label,key]) => (
                  <button key={key} onClick={() => loadMeItems(key)} style={{ background: 'rgba(255,255,255,0.08)', borderRadius: 16, padding: '8px 10px', border: '1px solid rgba(255,255,255,0.12)', display: 'flex', justifyContent: 'space-between', color: '#fff', cursor: 'pointer', textAlign: 'left', width: '100%' }}><span>{label}</span><strong>{meCounts[key]}</strong></button>
                ))}
              </div>
              <button onClick={loadMe} style={{ marginTop: 16, border: '1px solid rgba(255,255,255,0.18)', background: 'transparent', color: '#fff', padding: '10px 14px', borderRadius: 999, fontWeight: 700 }}>Refresh</button>
            </div>
            )
          ) : (
            <p style={{ opacity: 0.6, marginTop: 16 }}>No summary yet.</p>
          )}
        </section>
      ) : (
        <section className="findScreen">
          <div className="sharedHead">
            <div className="brand">letgo</div>
            <div className="lines">
              <div style={{ fontSize: 14, fontWeight: 700, whiteSpace: 'nowrap' }}>Give more. Waste less.</div>
              <div style={{ fontSize: 12, opacity: 0.6, whiteSpace: 'nowrap' }}>Including your time.</div>
            </div>
          </div>
          {!bucket && !selected && (
            <>
              <div className="eyebrow">NEAR YOU</div>
              <h1 style={{ marginTop: 8 }}>How far would you go?</h1>
              {findLoading ? (
                <p style={{ opacity: 0.6 }}>Finding nearby…</p>
              ) : findError ? (
                <p style={{ opacity: 0.6 }}>Couldn’t load nearby items. Check connection and retry.</p>
              ) : (
                <div className="bucketList">
                  {BANDS.map((minutes) => (
                    <button key={minutes} className="bucket" onClick={() => setBucket(minutes)}>
                      <strong>about ≤{minutes} min away</strong>
                      <span>{bucketCounts[minutes] || 0} things</span>
                      <b>›</b>
                    </button>
                  ))}
                </div>
              )}
              {!findLoading && !findError && findItems.length === 0 && (
                <p style={{ marginTop: 24, opacity: 0.7, lineHeight: 1.4 }}>
                  Nothing nearby yet — be the first to give something away
                </p>
              )}
              {geoMessage && !findLoading && findItems.length > 0 ? (
                <p style={{ marginTop: 16, opacity: 0.55, fontSize: 13, lineHeight: 1.4 }}>{geoMessage}</p>
              ) : !finderLoc && !findLoading && findItems.length > 0 ? (
                <p style={{ marginTop: 16, opacity: 0.55, fontSize: 13 }}>
                  Location unavailable — showing all items together (about ≤30 min away).
                </p>
              ) : null}
              {geoMessage && (
                <p style={{ marginTop: 8, opacity: 0.55, fontSize: 13 }}>{geoMessage}</p>
              )}
            </>
          )}

          {bucket && !selected && (
            <>
              <button className="back" onClick={() => setBucket(null)}>‹ Near you</button>
              <div className="eyebrow">about ≤{bucket} MINUTES AWAY</div>
              <h1>Free nearby.</h1>
              {findLoading ? (
                <p style={{ opacity: 0.6 }}>Loading…</p>
              ) : itemsForBucket.length === 0 ? (
                <p style={{ marginTop: 24, opacity: 0.7, lineHeight: 1.4 }}>
                  Nothing nearby yet — be the first to give something away
                </p>
              ) : (
                <div className="itemGrid">
                  {itemsForBucket.map((item) => {
                    const isClaimed = item.status === 'CLAIMED';
                    const isOwnAvailable = item.is_my_item && item.status === 'AVAILABLE';
                    return (
                      <div key={item.id} className="itemCard" style={{ position: 'relative' }}>
                        <button
                          onClick={() => setSelected(item)}
                          style={{
                            padding: 0,
                            border: 0,
                            background: 'transparent',
                            textAlign: 'left',
                            width: '100%',
                            cursor: 'pointer',
                            opacity: isClaimed ? 0.72 : 1,
                          }}
                        >
                          <div
                            style={{
                              aspectRatio: '1 / 1',
                              borderRadius: 20,
                              background: '#e6e2d9',
                              overflow: 'hidden',
                              position: 'relative',
                            }}
                          >
                            <img
                              src={item.image_url}
                              alt="Giveaway item"
                              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                            />
                            {isClaimed ? (
                              <span
                                style={{
                                  position: 'absolute',
                                  top: 8,
                                  left: 8,
                                  background: '#111',
                                  color: '#fff',
                                  fontSize: 11,
                                  fontWeight: 800,
                                  letterSpacing: 0.6,
                                  padding: '4px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                {item.is_my_claim ? 'Claimed by You' : 'Claimed'}
                              </span>
                            ) : null}
                            {isOwnAvailable ? (
                              <span
                                style={{
                                  position: 'absolute',
                                  top: 8,
                                  right: 8,
                                  background: 'rgba(255,255,255,0.92)',
                                  color: '#111',
                                  fontSize: 11,
                                  fontWeight: 800,
                                  padding: '4px 8px',
                                  borderRadius: 999,
                                }}
                              >
                                Yours
                              </span>
                            ) : null}
                          </div>
                          <div style={{ padding: '8px 3px 0' }}><span>about ≤{item._band} min away</span></div>
                          {isClaimed ? <div style={{ fontSize: 11, opacity: 0.6, padding: '0 3px 8px' }}>Claimed — tap to show Want</div> : null}
                        </button>
                        {isOwnAvailable ? (
                          <button
                            onClick={() => handleWithdraw(item.id)}
                            disabled={withdrawPendingId === item.id}
                            style={{
                              marginTop: 6,
                              width: '100%',
                              border: '1px solid rgba(0,0,0,0.12)',
                              background: withdrawPendingId === item.id ? 'rgba(0,0,0,0.08)' : '#111',
                              color: withdrawPendingId === item.id ? 'rgba(0,0,0,0.5)' : '#fff',
                              fontWeight: 800,
                              fontSize: 12,
                              letterSpacing: 0.6,
                              padding: '9px 0',
                              borderRadius: 12,
                              cursor: withdrawPendingId === item.id ? 'default' : 'pointer',
                            }}
                          >
                            {withdrawPendingId === item.id ? 'Withdrawing…' : 'Remove listing'}
                          </button>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
              {withdrawError ? <p style={{ marginTop: 12, opacity: 0.7, fontSize: 13 }}>{withdrawError}</p> : null}
            </>
          )}

          {selected && (
            <>
              <button className="back" onClick={() => { setSelected(null); setClaimed(false); setClaimResult(null); setClaimError(null); }}>‹ Back</button>
              <div className="heroItem" style={{ overflow: 'hidden', position: 'relative' }}>
                <img src={selected.image_url} alt="Giveaway item" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                {selected.status === 'CLAIMED' ? (
                  <span style={{ position: 'absolute', top: 8, left: 8, background: '#111', color: '#fff', fontSize: 11, fontWeight: 800, letterSpacing: 0.6, padding: '4px 8px', borderRadius: 999 }}>
                    {wanterMeta.isClaimer ? 'Claimed by You' : 'Claimed'}
                  </span>
                ) : null}
              </div>
              <div className="itemDetail">
                {selected.ai_metadata?.title ? (
                  <h1 style={{ fontSize: 24, margin: '0 0 6px', letterSpacing: -0.4 }}>
                    {selected.ai_metadata.title}
                  </h1>
                ) : null}
                <div className="eyebrow">about ≤{selected._band} MIN AWAY</div>
                <div className="approxMap"><span>Approximate location</span><div className="mapDot" /></div>
                <p style={{ opacity: 0.6, fontSize: 13, margin: '8px 0 16px' }}>
                  about ≤{selected._band} min away (approx distance, not a routed ETA)
                </p>
                {selected.ai_metadata ? (
                  <div style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 700, textTransform: 'capitalize' }}>{selected.ai_metadata.category}</div>
                    {Array.isArray(selected.ai_metadata.tags) && selected.ai_metadata.tags.length ? (
                      <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {selected.ai_metadata.tags.map((t, i) => (
                          <span key={i} style={{ fontSize: 12, background: '#e6e2d9', padding: '4px 8px', borderRadius: 999, color: '#000' }}>{t}</span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {/* pickup_note is never exposed publicly (P0) — detail omits it. */}
                {selected.status === 'AVAILABLE' && (selected.is_my_item || wanterMeta.isGiver) ? (
                  <button
                    className="claim"
                    onClick={() => handleWithdraw(selected.id)}
                    disabled={withdrawPendingId === selected.id}
                    style={{ background: '#111' }}
                  >
                    {withdrawPendingId === selected.id ? 'Withdrawing…' : 'Remove listing'}
                  </button>
                ) : selected.status === 'AVAILABLE' ? (
                  <button
                    className={claimed ? 'claim claimed' : 'claim'}
                    onClick={handleClaim}
                    disabled={claimPending || claimed}
                  >
                    {claimPending ? 'Claiming…' : claimed ? 'CLAIMED' : 'CLAIM'}
                  </button>
                ) : selected.status === 'CLAIMED' ? (
                  <>
                    {wanterMeta.isClaimer ? (
                      <button
                        className="claim"
                        onClick={handleUnclaim}
                        disabled={unclaimPending}
                        style={{ background: '#111' }}
                      >
                        {unclaimPending ? 'Releasing…' : 'Release claim'}
                      </button>
                    ) : !wanterMeta.isGiver && !wanterMeta.isClaimer ? (
                      <button
                        className={hasWanted ? 'claim claimed' : 'claim'}
                        onClick={handleWant}
                        disabled={wantPending || hasWanted}
                        style={hasWanted ? { background: '#d9d5cc', color: '#111' } : undefined}
                      >
                        {wantPending ? '…' : hasWanted ? 'You want one like this' : 'Want one like this'}
                      </button>
                    ) : null}
                    <p style={{ fontSize: 13, opacity: 0.7, marginTop: 8, textAlign: 'center' }}>
                      {wantCount} people want one like this
                    </p>
                    <button className="back" onClick={() => { setSelected(null); setClaimed(false); setClaimResult(null); setClaimError(null); }} style={{ display: 'block', margin: '0 auto 28px' }}>‹ Back</button>
                    {wanterMeta.isGiver ? <p style={{ fontSize: 12, opacity: 0.55, textAlign: 'center' }}>You gave this away — others can Want it.</p> : null}
                    {wanterMeta.isClaimer ? <p style={{ fontSize: 12, opacity: 0.55, textAlign: 'center' }}>You claimed this — waiting for pickup.</p> : null}
                    {unclaimError ? <p className="claimNote" style={{ opacity: 0.7 }}>{unclaimError}</p> : null}
                  </>
                ) : null}
                {claimResult === 'claimed' && selected.status !== 'CLAIMED' ? <p className="claimNote">Claim confirmed. Pickup arrangements aren't available in LetGo yet.</p> : null}
                {claimResult === 'already_claimed' && selected.status === 'CLAIMED' ? (
                  <p className="claimNote" style={{ color: '#8a0000' }}>
                    {claimError || 'Already claimed — someone grabbed it first.'}
                  </p>
                ) : null}
                {claimResult == null && claimError && selected.status === 'AVAILABLE' ? <p className="claimNote" style={{ opacity: 0.7 }}>{claimError}</p> : null}
              </div>
            </>
          )}
        </section>
      )}

      <nav className="bottomNav">
        <button className={tab === 'give' ? 'active' : ''} onClick={() => setTab('give')}><span>●</span>Give</button>
        <button className={tab === 'me' ? 'active' : ''} onClick={() => setTab('me')}><span>☻</span>Me</button>
        <button className={tab === 'find' ? 'active' : ''} onClick={showFind}><span>⌖</span>Find</button>
      </nav>
    </main>
  );
}
