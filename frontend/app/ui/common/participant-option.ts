import { Option } from 'react-multi-select-component';
import { BasicUserDetails, ParticipantSummary } from '@/app/lib/definitions';

/**
 * A person as the multi-select widgets see them.
 *
 * Shared by expenses and groups, which both let the user pick people and both need to
 * find someone by email who is not already on screen.
 */
export type ParticipantOption = Option & {
  key: string;
  // Kept alongside the id so participants stay searchable by email, since `value`
  // is now an opaque user id that a user would never type.
  email: string | null;
};

export const toParticipantOption = (user: BasicUserDetails | ParticipantSummary): ParticipantOption => ({
  key: user.id,
  label: user.name,
  value: user.id,
  email: user.email,
});
