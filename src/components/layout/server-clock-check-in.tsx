import { useEffect, useRef } from "react";
import {
  useConvexAuth,
  useConvexConnectionState,
  useMutation,
} from "convex/react";

import { api } from "../../../convex/_generated/api";
import { getViewerTimeZone } from "@/lib/viewer-timezone";
import {
  clearServerClockGap,
  getDeviceId,
  setServerClockGap,
} from "@/lib/server-clock";
import { devLog } from "@/lib/dev-log";

/**
 * Records this device's check-in on open and after each reconnect, once
 * Convex reports no in-flight mutations. Never sends while disconnected.
 */
export function ServerClockCheckIn() {
  const { isAuthenticated } = useConvexAuth();
  const { isWebSocketConnected, hasInflightRequests } =
    useConvexConnectionState();
  const checkIn = useMutation(api.serverClock.checkIn);
  const recordVisit = useMutation(api.adminStats.recordVisit);
  const didOpen = useRef(false);
  const pendingReconnect = useRef(false);
  const prevConnected = useRef<boolean | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    return () => {
      clearServerClockGap();
      didOpen.current = false;
      sending.current = false;
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      clearServerClockGap();
      didOpen.current = false;
      pendingReconnect.current = false;
      prevConnected.current = null;
      return;
    }

    if (prevConnected.current === false && isWebSocketConnected) {
      pendingReconnect.current = true;
    }
    prevConnected.current = isWebSocketConnected;

    if (!isWebSocketConnected) return;
    if (hasInflightRequests || sending.current) return;
    if (didOpen.current && !pendingReconnect.current) return;

    didOpen.current = true;
    pendingReconnect.current = false;
    sending.current = true;
    const sendTime = Date.now();
    const timeZone = getViewerTimeZone();
    void recordVisit().catch((error: unknown) => {
      devLog.warn("adminStats", "recordVisit failed", error);
    });
    void checkIn({
      deviceId: getDeviceId(),
      ...(timeZone ? { timeZone } : {}),
    })
      .then(({ serverNow }) => {
        const roundTrip = Date.now() - sendTime;
        setServerClockGap(serverNow - (sendTime + roundTrip / 2));
      })
      .catch((error: unknown) => {
        devLog.warn("serverClock", "checkIn failed", error);
      })
      .finally(() => {
        sending.current = false;
      });
  }, [
    isAuthenticated,
    isWebSocketConnected,
    hasInflightRequests,
    checkIn,
    recordVisit,
  ]);

  useEffect(() => {
    if (!isAuthenticated) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void recordVisit().catch((error: unknown) => {
        devLog.warn("adminStats", "recordVisit failed", error);
      });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [isAuthenticated, recordVisit]);

  return null;
}
