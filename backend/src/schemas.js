import { z } from 'zod';

const phoneNumber = z.string().trim().max(32)
  .transform((value) => {
    const compact = value.replace(/[\s()-]/g, '');
    if (/^\d{9}$/.test(compact)) return `+998${compact}`;
    if (/^998\d{9}$/.test(compact)) return `+${compact}`;
    return compact;
  })
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/, 'Use an international number or a 9-digit Uzbek number.'));

const name = z.string().trim().min(1).max(80);

export const customerRegistration = z.strictObject({
  firstName: name,
  lastName: name,
  phoneNumber,
  password: z.string().min(8).max(128).optional(),
});

export const passwordRegistration = z.strictObject({
  phoneNumber,
  password: z.string().min(12).max(128),
});

export const login = z.strictObject({
  phoneNumber,
  password: z.string().min(1).max(128),
});

export const companyInput = z.strictObject({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase()),
  company_rating: z.number().min(0).max(5).optional(),
});

export const merchantRegistration = passwordRegistration.extend({
  company: companyInput.optional(),
  companyId: z.string().regex(/^[a-f0-9]{24}$/i, 'Use a valid company ID.').optional(),
}).refine(({ company, companyId }) => !company || !companyId, 'Choose either a new company or an existing company.');
