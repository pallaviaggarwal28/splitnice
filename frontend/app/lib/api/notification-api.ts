import { UserNotificationList } from "../definitions";
import { apiFetch, validateApiResponse } from "./client";

export async function getNotifications() {
    const response = await apiFetch('/notifications', {
        method: 'GET',
        cache: 'no-store'
    });
    return await validateApiResponse<UserNotificationList>(response)

}

export async function markNotificationAsRead(ids: string[]) {
    const response = await apiFetch('/notifications/mark-as-read', {
        method: 'POST',
        body: JSON.stringify({ ids }),
    });
    return response.ok
}