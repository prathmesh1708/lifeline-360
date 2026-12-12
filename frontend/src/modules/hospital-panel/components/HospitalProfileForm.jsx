import { useState } from 'react'
import { MapPin, X } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Field, Toggle } from './ui'
import LocationPicker from '@/components/maps/LocationPicker'

export const CATEGORIES = ['Government', 'Private', 'Trust / Charitable', 'Medical college']
/** Starting points for the speciality chips; the hospital can type any other. */
export const COMMON_SPECIALITIES = ['General medicine', 'General surgery', 'Cardiology', 'Orthopaedics', 'Neurology', 'Nephrology', 'Oncology', 'Paediatrics', 'Obstetrics & gynaecology', 'ENT', 'Ophthalmology', 'Urology']

/** Server profile → flat form state. */
export function formFromPartner(p = {}) {
  const d = p.details || {}
  return {
    displayName: p.displayName || '',
    city: p.city || '',
    area: p.area || '',
    category: d.category || '',
    registrationNo: d.registrationNo || '',
    inCharge: d.inCharge || '',
    accreditation: d.accreditation || '',
    phone: (d.phone || '').replace(/^\+91/, ''),
    emergencyPhone: (d.emergencyPhone || '').replace(/^\+91/, ''),
    email: d.email || '',
    state: d.state || '',
    address: d.address || '',
    pincode: d.pincode || '',
    about: d.about || '',
    specialities: d.specialities || [],
    bedCount: d.bedCount ?? 0,
    emergency24x7: d.emergency24x7 ?? true,
    bloodBank: d.bloodBank ?? false,
    ayushmanEmpanelled: d.ayushman?.empanelled ?? true,
    ayushmanCode: d.ayushman?.hospitalCode || '',
    lat: d.location?.lat ?? '',
    lng: d.location?.lng ?? '',
  }
}

/** Flat form state → PUT /partner/profile body. */
export function bodyFromForm(f) {
  const { displayName, city, area, lat, lng, ayushmanEmpanelled, ayushmanCode, ...d } = f
  return {
    displayName: displayName.trim(),
    city: city.trim(),
    area: area.trim(),
    details: {
      ...d,
      bedCount: Number(d.bedCount) || 0,
      ayushman: { empanelled: Boolean(ayushmanEmpanelled), hospitalCode: (ayushmanCode || '').trim() },
      ...(lat !== '' && lng !== '' ? { location: { lat: Number(lat), lng: Number(lng) } } : {}),
    },
  }
}

/** Server field errors ("details.address", "details.ayushman.hospitalCode") → form keys. */
export const flattenErrors = (fe = {}) =>
  Object.fromEntries(
    Object.entries(fe).map(([k, v]) => [
      k
        .replace(/^details\.ayushman\.hospitalCode$/, 'ayushmanCode')
        .replace(/^details\./, '')
        .replace(/^location\..*/, 'lat'),
      v,
    ])
  )

export const DETAIL_KEYS = ['displayName', 'category', 'registrationNo', 'inCharge', 'accreditation', 'phone', 'emergencyPhone', 'email', 'ayushmanCode']

/**
 * The registration profile in two parts: `details` (who you are, and your
 * PM-JAY empanelment) and `location` (where you are, what you treat).
 * `part="all"` shows both.
 */
export default function HospitalProfileForm({ form, setForm, errors = {}, part = 'all' }) {
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }))
  const [specDraft, setSpecDraft] = useState('')
  const addSpeciality = (v) => {
    const s = (v ?? specDraft).trim()
    if (s && !form.specialities.includes(s)) setForm((f) => ({ ...f, specialities: [...f.specialities, s].slice(0, 40) }))
    setSpecDraft('')
  }

  const details = (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field className="sm:col-span-2" label="Hospital name" required name="displayName" placeholder="e.g. Arogya Multispeciality Hospital" value={form.displayName} onChange={set('displayName')} error={errors.displayName} />
      <div className="sm:col-span-2">
        <span className="mb-1.5 block text-sm font-semibold text-ink-800">
          Type of hospital <span className="text-emergency-600">*</span>
        </span>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Type of hospital">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={form.category === c}
              onClick={() => set('category')(c)}
              className={cn('rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition', form.category === c ? 'border-brand-500 bg-brand-50 text-brand-800 ring-2 ring-brand-100' : 'border-ink-200 text-ink-700 hover:border-ink-300')}
            >
              {c}
            </button>
          ))}
        </div>
        {errors.category ? <span className="mt-1 block text-xs font-medium text-emergency-700">{errors.category}</span> : null}
      </div>

      <div className="rounded-2xl border border-brand-200 bg-brand-50/50 p-4 sm:col-span-2">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-ink-800">Empanelled under Ayushman Bharat (PM-JAY)</p>
            <p className="text-xs text-ink-500">Lifeline 360 lists hospitals patients can use their PM-JAY card at. Your empanelment letter is checked during verification.</p>
          </div>
          <Toggle checked={form.ayushmanEmpanelled} onChange={set('ayushmanEmpanelled')} label="PM-JAY empanelled" />
        </div>
        {form.ayushmanEmpanelled ? (
          <Field
            className="mt-3"
            label="PM-JAY hospital code"
            required
            name="ayushmanCode"
            placeholder="e.g. PMJAY-KA-0442"
            hint="The code on your empanelment letter from the State Health Agency."
            value={form.ayushmanCode}
            onChange={set('ayushmanCode')}
            error={errors.ayushmanCode}
          />
        ) : null}
      </div>

      <Field label="Clinical establishment registration" required name="registrationNo" placeholder="e.g. KA-CEA-2019-4421" value={form.registrationNo} onChange={set('registrationNo')} error={errors.registrationNo} />
      <Field label="Medical superintendent / director" required name="inCharge" placeholder="Dr. full name" value={form.inCharge} onChange={set('inCharge')} error={errors.inCharge} />
      <Field label="Accreditation (optional)" name="accreditation" placeholder="e.g. NABH H-2231" value={form.accreditation} onChange={set('accreditation')} error={errors.accreditation} />
      <Field label="Email" type="email" name="email" placeholder="care@hospital.in" value={form.email} onChange={set('email')} error={errors.email} />
      <Field
        label="Hospital phone"
        required
        name="phone"
        inputMode="tel"
        placeholder="Landline or mobile"
        hint="Patients call this number. Not your login number."
        value={form.phone}
        onChange={(e) => set('phone')(e.target.value.replace(/[^\d+]/g, '').slice(0, 13))}
        error={errors.phone}
      />
      <Field
        label="Emergency / casualty number"
        name="emergencyPhone"
        inputMode="tel"
        placeholder="Optional"
        value={form.emergencyPhone}
        onChange={(e) => set('emergencyPhone')(e.target.value.replace(/[^\d+]/g, '').slice(0, 13))}
        error={errors.emergencyPhone}
      />
    </div>
  )

  const location = (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field className="sm:col-span-2" as="textarea" rows={2} label="Full address" required name="address" placeholder="Building, street, landmark" value={form.address} onChange={set('address')} error={errors.address} />
      <Field label="Area / locality" required name="area" value={form.area} onChange={set('area')} error={errors.area} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="City" required name="city" value={form.city} onChange={set('city')} error={errors.city} />
        <Field label="Pincode" required name="pincode" inputMode="numeric" value={form.pincode} onChange={(e) => set('pincode')(e.target.value.replace(/\D/g, '').slice(0, 6))} error={errors.pincode} />
      </div>
      <Field className="sm:col-span-2" label="State" required name="state" placeholder="e.g. Karnataka" value={form.state} onChange={set('state')} error={errors.state} />

      <div className="rounded-2xl border border-ink-200 p-4 sm:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-800">
              <MapPin className="size-4 text-brand-600" aria-hidden /> Map location <span className="text-emergency-600">*</span>
            </p>
            <p className="mt-0.5 text-xs text-ink-500">Used to show you to patients nearby and to sort by distance.</p>
          </div>
        </div>
        <LocationPicker
          className="mt-3"
          value={{ lat: form.lat, lng: form.lng }}
          onChange={(p) => setForm((f) => ({ ...f, lat: p.lat, lng: p.lng }))}
          onAddress={(a) => setForm((f) => ({ ...f, address: f.address || a.formattedAddress, area: a.area || f.area, city: a.city || f.city, pincode: a.pincode || f.pincode, state: a.state || f.state }))}
        />
        {errors.lat ? <p className="mt-1 text-xs font-medium text-emergency-700">{errors.lat}</p> : null}
      </div>

      <div className="sm:col-span-2">
        <span className="mb-1.5 block text-sm font-semibold text-ink-800">Specialities you treat</span>
        <div className="flex gap-2">
          <input
            className="h-11 min-w-0 flex-1 rounded-xl border border-ink-200 px-3.5 text-sm focus:border-brand-500 focus:ring-3 focus:ring-brand-100 focus:outline-none"
            placeholder="Add a speciality"
            value={specDraft}
            onChange={(e) => setSpecDraft(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addSpeciality())}
          />
          <button type="button" onClick={() => addSpeciality()} className="h-11 rounded-xl border border-ink-200 px-4 text-sm font-semibold hover:bg-ink-50">
            Add
          </button>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {COMMON_SPECIALITIES.filter((s) => !form.specialities.includes(s)).map((s) => (
            <button key={s} type="button" onClick={() => addSpeciality(s)} className="rounded-full border border-dashed border-ink-300 px-3 py-1 text-xs font-semibold text-ink-500 hover:border-brand-400 hover:text-brand-700">
              + {s}
            </button>
          ))}
        </div>
        {form.specialities.length ? (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {form.specialities.map((s) => (
              <span key={s} className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pr-1 pl-3 text-xs font-semibold text-brand-800">
                {s}
                <button type="button" aria-label={`Remove ${s}`} onClick={() => setForm((f) => ({ ...f, specialities: f.specialities.filter((x) => x !== s) }))} className="grid size-5 place-items-center rounded-full hover:bg-brand-100">
                  <X className="size-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        {errors.specialities ? <span className="mt-1 block text-xs font-medium text-emergency-700">{errors.specialities}</span> : null}
      </div>

      <Field
        label="Beds in total"
        name="bedCount"
        inputMode="numeric"
        hint="Sanctioned beds. You keep the free count up to date from the Beds page."
        value={form.bedCount}
        onChange={(e) => set('bedCount')(e.target.value.replace(/\D/g, '').slice(0, 5))}
        error={errors.bedCount}
      />
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-ink-200 p-3">
          <div>
            <p className="text-sm font-semibold text-ink-800">24×7 emergency</p>
            <p className="text-xs text-ink-500">Casualty always staffed</p>
          </div>
          <Toggle checked={form.emergency24x7} onChange={set('emergency24x7')} label="24×7 emergency" />
        </div>
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-ink-200 p-3">
          <div>
            <p className="text-sm font-semibold text-ink-800">Blood bank on site</p>
            <p className="text-xs text-ink-500">Shown to patients as a facility</p>
          </div>
          <Toggle checked={form.bloodBank} onChange={set('bloodBank')} label="Blood bank on site" />
        </div>
      </div>

      <Field
        className="sm:col-span-2"
        as="textarea"
        rows={3}
        label="About your hospital (optional)"
        name="about"
        placeholder="A short paragraph patients see on your page"
        value={form.about}
        onChange={set('about')}
        error={errors.about}
      />
    </div>
  )

  if (part === 'details') return details
  if (part === 'location') return location
  return (
    <div className="space-y-8">
      {details}
      <hr className="border-ink-100" />
      {location}
    </div>
  )
}
