import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { loadOwnProfile } from '../lib/friends/profileReads';
import {
  initRevenueCat,
  loginRevenueCat,
  getCustomerInfo,
  deriveTierFromEntitlements,
  derivePlanFromEntitlements,
  isAvailable as rcIsAvailable,
} from '../lib/billing/revenuecat';

/**
 * Reads tier from `profiles.tier` (Supabase) as the canonical source
 * of truth. On native platforms with RevenueCat configured, ALSO reads
 * the platform's CustomerInfo and reconciles upward — if the user
 * paid on iOS / Android but the webhook hasn't yet synced into
 * profiles.tier, we still know they're Pro on this device.
 *
 * The reconciliation is one-way: RC can upgrade us in-memory, but we
 * never demote a user whose profiles.tier says they're Pro. That keeps
 * lifetime / promo grants safe even if RC entitlements briefly fail.
 */
export function useSubscription(userId) {
  const [tier, setTier] = useState('free');
  // proPlan = 'monthly' | 'annual' | 'lifetime' | null. Independent of
  // `tier` so a free user is null but a pro user can be either monthly
  // or annual (drives the migration banner + plan label in Settings).
  const [proPlan, setProPlan] = useState(null);
  // When this account got Pro (the profile's tier_updated_at, or the
  // store's own date while the profile hasn't caught up). null = the
  // profile has no date. Read by accentAccess: an account that had Pro
  // before three accents became earned-only keeps them.
  const [proSince, setProSince] = useState(null);
  const [proIsLive, setProIsLive] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function load() {
      // Fetch both Supabase reads in parallel
      // tier is no longer readable by a direct select once the column
      // grants are narrowed (item 83) — it comes from the my_profile RPC
      // (loadOwnProfile falls back to today's select until that SQL runs).
      const [profileResult, configResult] = await Promise.all([
        loadOwnProfile(userId).then(data => ({ data, error: null }), error => ({ data: null, error })),
        supabase
          .from('config')
          .select('value')
          .eq('key', 'pro_live')
          .maybeSingle(),
      ]);
      if (cancelled) return;

      let dbTier = 'free';
      // Only a read that SUCCEEDED and found no row means "first login".
      // A failed read (offline, a blip) must not try to create the row —
      // the insert would only bounce off the existing one.
      if (!profileResult.data && !profileResult.error) {
        // Insert the id ONLY. `tier` is server-owned — the column grant
        // in supabase/profiles_column_lockdown.sql withholds it from
        // the client, so naming it here would make first login fail
        // with "permission denied for column tier". The column default
        // is 'free', which is what we wanted anyway.
        await supabase
          .from('profiles')
          .insert({ id: userId })
          .single();
      } else if (profileResult.data) {
        dbTier = profileResult.data.tier || 'free';
      }
      setTier(dbTier);
      setProSince(dbTier === 'free' ? null : profileResult.data.tier_updated_at || null);

      if (configResult.data) {
        setProIsLive(configResult.data.value === 'true');
      }

      setLoading(false);

      // ── RevenueCat reconcile (native only, no-op on web) ──
      // Fire-and-forget. Init the SDK with our userId so RC can
      // attribute purchases on this device. If their CustomerInfo
      // shows a Pro entitlement we don't yet know about (e.g. they
      // bought on phone, signed in on web), upgrade in-memory.
      try {
        await initRevenueCat({ userId });
        if (!(await rcIsAvailable())) return;
        // Attribute future purchases to this Supabase user so a device
        // signed into multiple accounts doesn't cross-contaminate.
        // Returns the post-login CustomerInfo, saving us a separate
        // getCustomerInfo round-trip.
        const loginInfo = await loginRevenueCat(userId);
        const info = loginInfo || await getCustomerInfo();
        if (cancelled || !info) return;
        const rcTier = deriveTierFromEntitlements(info.entitlements?.active);
        if (rcTier !== 'free' && dbTier === 'free') {
          // RC says Pro but DB says free — trust RC for this session.
          // The webhook → profiles.tier sync will catch up server-side
          // (or we surface a "Restore purchases" prompt if not).
          setTier(rcTier);
          const bought = Object.values(info.entitlements?.active || {}).map(e => e?.originalPurchaseDate).filter(Boolean).sort()[0];
          setProSince(bought || new Date().toISOString());
        }
        // Plan is always derived from RC (DB only stores tier, not plan)
        // so this runs regardless of which side wins on tier itself.
        const rcPlan = derivePlanFromEntitlements(info.entitlements?.active);
        if (rcPlan) setProPlan(rcPlan);
      } catch {
        // Silent — RC is an enhancement, never a blocker
      }
    }

    load();
    return () => { cancelled = true; };
  }, [userId]);

  const isPro = tier === 'pro';
  const isLifetime = tier === 'lifetime';

  // Lifetime users get proPlan='lifetime' even if RC didn't surface
  // it explicitly — keeps the Settings label honest.
  const effectivePlan = proPlan || (isLifetime ? 'lifetime' : null);

  return {
    tier,
    isPro,
    isLifetime,
    isFree: tier === 'free',
    // hasPro = "has Pro-level entitlements regardless of how they got
    // them (active sub OR lifetime purchase)". Prefer this for any new
    // gate so lifetime users never get silently locked out.
    hasPro: isPro || isLifetime,
    // proPlan distinguishes monthly vs annual within the pro tier.
    // null = free user OR pro user whose plan can't be determined yet.
    // Drives the migration banner and the plan label in Settings.
    proPlan: effectivePlan,
    proSince,
    isMonthly: effectivePlan === 'monthly',
    isAnnual:  effectivePlan === 'annual',
    proIsLive,
    loading,
  };
}
