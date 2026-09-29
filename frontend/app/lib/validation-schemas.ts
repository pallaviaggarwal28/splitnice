/**
 * Form validation schemas.
 *
 * Deliberately a plain module rather than part of the action files: a `'use server'`
 * module may only export async functions, so schemas and constants shared between
 * actions cannot live alongside them.
 */
import { z } from 'zod';
import { Currency, ExpenseCategory, SplitStrategy, UpdatePasswordMode } from './definitions';

export const VALIDATION_ERROR_MESSAGE = 'Please fix the validation errors';

// Names are letters, spaces, apostrophes and hyphens - never digits or symbols.
// Unicode-aware on purpose: an ASCII-only rule would reject Åsa, Öberg and José,
// which is unacceptable for an app whose users are largely Swedish.
const NAME_PATTERN = /^[\p{L}\p{M}][\p{L}\p{M}\s'-]*$/u;

export const ExpenseValidationSchema = z.object({
  description: z.string().min(1, { error: "Description is required" }),
  // Kept as the string the user typed rather than coerced to a number. A JSON number
  // is an IEEE double, and money that has passed through one is no longer exact - the
  // backend stores Decimal precisely, so the client must not degrade it on the way in.
  amount: z.string({ error: "Amount is required" })
    .min(1, { error: "Amount is required" })
    .refine((value) => Number.isFinite(Number(value)) && Number(value) > 0,
      { error: "Please enter a valid amount" }),
  // An expense is denominated in exactly one currency and is never converted, so this
  // is part of what the expense *is* rather than a display preference.
  currency: z.enum(Currency, { error: "Please select a currency." }),
  // Reporting only, and always present: the select offers no blank option and the
  // backend defaults it, so an expense is never left without one.
  category: z.enum(ExpenseCategory, { error: "Please select a category." }),
  // The UI shows participant names, but the option values (and therefore the
  // submitted data) are user ids, so these are validated as UUIDs.
  participants: z.array(z.uuid({ error: "Invalid participant selected" })).min(1, { error: "Minimum 1 participant required" }),
  strategy: z.enum(SplitStrategy, { error: "Split Strategy is required." }),
  paidById: z.uuid({ error: "Please select who paid." }),
  // Optional: an expense need not belong to a group. The empty option submits "",
  // which is normalised to undefined before parsing rather than being rejected as a
  // malformed uuid.
  groupId: z.uuid({ error: "Invalid group selected" }).optional(),
});

// Reusable password validation schema (for new passwords)
export const PasswordSchema = z.string()
  .min(6, { error: "Password must be at least 6 characters" })
  .regex(/[0-9]/, { error: "Password must contain at least one number" })
  .regex(/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/, { error: "Password must contain at least one special character" });

// Login form validation
export const LoginValidationSchema = z.object({
  email: z.email({ error: "Please enter a valid email address" }),
  password: z.string()
    .min(1, { error: "Password is required" }),
});

// Shared so that signing up and renaming later enforce the same rule. Without this,
// a user could sign up under a valid name and then rename to anything they liked.
export const NameSchema = z.string()
  .trim()
  .min(1, { error: "Name is required" })
  .min(2, { error: "Name must be at least 2 characters" })
  .max(100, { error: "Name must not exceed 100 characters" })
  .regex(NAME_PATTERN, { error: "Name can only contain letters, spaces, apostrophes and hyphens" });

// Signup form validation
export const SignupValidationSchema = z.object({
  name: NameSchema,
  email: z.email({ error: "Please enter a valid email address" }),
  password: PasswordSchema,
});

export const createUpdatePasswordValidationSchema = (mode: UpdatePasswordMode) => {
  const baseSchema: Record<string, any> = {
    newPassword: PasswordSchema,
    confirmPassword: PasswordSchema,
  };

  if (mode !== UpdatePasswordMode.RESET) {
    baseSchema.email = z.email({ error: "Please enter a valid email address" });
  } else {
    // Old password is just for verification, doesn't need strength requirements
    baseSchema.oldPassword = z.string().min(1, { error: "Current password is required" });
  }

  return z.object(baseSchema).refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });
};

// Group form validation. Mirrors the backend's CreateGroupRequest / UpdateGroupRequest
// so a group the form accepts is never refused by the API for its shape.
export const GroupValidationSchema = z.object({
  name: z.string()
    .trim()
    .min(1, { error: "Group name is required" })
    .max(100, { error: "Group name must not exceed 100 characters" }),
  description: z.string()
    .trim()
    .max(500, { error: "Description must not exceed 500 characters" })
    .optional(),
});

// A group needs at least one other person: the creator joins implicitly as its admin,
// so a group of one has nothing to split.
export const GroupMemberIdsSchema = z.array(z.uuid({ error: "Invalid member selected" }))
  .min(1, { error: "Select at least one other member" });
