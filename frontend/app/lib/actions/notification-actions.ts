'use server';

import { markNotificationAsRead } from "../api/notification-api";

export async function markNotificationsAsRead(ids: string[]) {
    await markNotificationAsRead(ids)
}