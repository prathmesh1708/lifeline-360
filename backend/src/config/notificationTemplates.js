/**
 * Every notification the platform sends (Phase 10). Admins can edit the title,
 * text and on/off switch of each one (Admin → Notifications → Templates);
 * these are the defaults. `{{name}}` placeholders are filled from the event.
 * `to` is who receives it: customer, driver, vendor, caretaker, lab,
 * blood_bank or hospital.
 */
export const NOTIFICATION_TEMPLATES = [
  // Ambulance
  { key: 'ambulance.accepted', to: 'customer', service: 'ambulance', title: 'Ambulance on the way', body: '{{driver}} is coming in {{vehicle}}. Booking {{code}}.' },
  { key: 'ambulance.arrived', to: 'customer', service: 'ambulance', title: 'Ambulance has arrived', body: 'Your ambulance is at the pickup point. Booking {{code}}.' },
  { key: 'ambulance.completed', to: 'customer', service: 'ambulance', title: 'Trip complete', body: 'Booking {{code}} is complete. Fare {{amount}}.' },
  { key: 'ambulance.no_driver', to: 'customer', service: 'ambulance', title: 'No ambulance free right now', body: 'We couldn’t find a free ambulance for {{code}}. Tap to try again or call the helpline.' },
  { key: 'ambulance.cancelled', to: 'customer', service: 'ambulance', title: 'Booking cancelled', body: 'Booking {{code}} was cancelled. {{reason}}' },
  { key: 'driver.new_offer', to: 'driver', service: 'ambulance', title: 'New ambulance request', body: 'Pickup {{distance}} away. Accept within {{seconds}} seconds.' },
  { key: 'driver.sos_alert', to: 'driver', service: 'ambulance', title: '🚨 EMERGENCY — ambulance needed now', body: 'SOS {{distance}} away. First to accept takes the trip — {{seconds}} seconds.' },
  { key: 'ambulance.sos_received', to: 'customer', service: 'ambulance', title: 'Alerting ambulances near you', body: 'Help is being called for {{code}}. Stay on this screen — in the meantime you can also call 112.' },
  // Medicine
  { key: 'medicine.quote_sent', to: 'customer', service: 'medicine', title: 'Please review your order', body: '{{vendor}} changed order {{code}}. New total {{amount}} — approve to start packing.' },
  { key: 'medicine.packing', to: 'customer', service: 'medicine', title: 'Pharmacy is packing your order', body: '{{vendor}} is packing order {{code}}.' },
  { key: 'medicine.ready', to: 'customer', service: 'medicine', title: 'Medicines out for delivery', body: 'Order {{code}} is on its way. Your delivery code is in the app.' },
  { key: 'medicine.delivered', to: 'customer', service: 'medicine', title: 'Order delivered', body: 'Order {{code}} was delivered. Get well soon!' },
  { key: 'medicine.no_vendor', to: 'customer', service: 'medicine', title: 'No pharmacy available', body: 'No nearby pharmacy has the medicines for order {{code}} right now. Tap to try again.' },
  { key: 'medicine.cancelled', to: 'customer', service: 'medicine', title: 'Order cancelled', body: 'Order {{code}} was cancelled. {{reason}}' },
  { key: 'vendor.new_order', to: 'vendor', service: 'medicine', title: 'New order', body: 'Order {{code}} with {{items}} items. Accept within {{minutes}} minutes.' },
  // Nursing
  { key: 'nursing.accepted', to: 'customer', service: 'nursing', title: 'Caretaker confirmed', body: '{{caretaker}} will look after {{patient}} from {{start}}.' },
  { key: 'nursing.on_the_way', to: 'customer', service: 'nursing', title: 'Caretaker on the way', body: '{{caretaker}} is heading to you. Booking {{code}}.' },
  { key: 'nursing.in_progress', to: 'customer', service: 'nursing', title: 'Care has started', body: '{{caretaker}} has checked in. Follow the care tasks in the app.' },
  { key: 'nursing.completed', to: 'customer', service: 'nursing', title: 'Shift complete', body: 'Booking {{code}} is complete. Please rate the care.' },
  { key: 'nursing.no_caretaker', to: 'customer', service: 'nursing', title: 'No caretaker available', body: 'Everyone nearby is booked for {{code}}. Tap to try again or pick another time.' },
  { key: 'nursing.cancelled', to: 'customer', service: 'nursing', title: 'Booking cancelled', body: 'Booking {{code}} was cancelled. {{reason}}' },
  { key: 'caretaker.new_request', to: 'caretaker', service: 'nursing', title: 'New booking request', body: '{{service}} for {{patient}} from {{start}}. Respond within {{minutes}} minutes.' },
  // Lab
  { key: 'lab.agent_assigned', to: 'customer', service: 'lab', title: 'Collection agent assigned', body: '{{agent}} will collect your sample on {{slot}}.' },
  { key: 'lab.sample_collected', to: 'customer', service: 'lab', title: 'Sample collected', body: 'Your sample for {{code}} is on its way to the lab.' },
  { key: 'lab.report_ready', to: 'customer', service: 'lab', title: 'Your report is ready', body: 'Open the report for {{code}} in the app.' },
  { key: 'lab.cancelled', to: 'customer', service: 'lab', title: 'Lab booking cancelled', body: 'Booking {{code}} was cancelled. {{reason}}' },
  { key: 'lab.rescheduled', to: 'customer', service: 'lab', title: 'Collection rescheduled', body: 'Sample collection for {{code}} is now on {{slot}}.' },
  // Laboratory panel (to the lab)
  { key: 'labpanel.new_booking', to: 'lab', service: 'lab', title: 'New home collection booking', body: '{{code}}: {{tests}} for {{patient}} on {{slot}}. Assign a collector.' },
  { key: 'labpanel.cancelled', to: 'lab', service: 'lab', title: 'Booking cancelled', body: '{{code}} on {{slot}} was cancelled by the customer.' },
  { key: 'labpanel.paid', to: 'lab', service: 'payment', title: 'Booking paid online', body: '{{code}} was paid online ({{amount}}).' },
  // Doctor
  { key: 'doctor.booked', to: 'customer', service: 'doctor', title: 'Appointment booked', body: '{{doctor}} on {{start}}. Booking {{code}}.' },
  { key: 'doctor.completed', to: 'customer', service: 'doctor', title: 'Consultation notes', body: '{{doctor}} added notes for {{code}}. Open them in the app.' },
  { key: 'doctor.cancelled', to: 'customer', service: 'doctor', title: 'Appointment cancelled', body: '{{doctor}} on {{start}} was cancelled. {{reason}}' },
  // Blood
  { key: 'blood.accepted', to: 'customer', service: 'blood', title: 'Blood units reserved', body: '{{bank}} reserved {{units}} × {{group}} for you. Collect before {{until}}.' },
  { key: 'blood.declined', to: 'customer', service: 'blood', title: 'Blood bank couldn’t help', body: '{{bank}} couldn’t reserve {{group}} for {{code}}. Try another bank.' },
  // Blood Bank panel (to the bank)
  { key: 'bloodbank.request', to: 'blood_bank', service: 'blood', title: 'New blood request · {{urgency}}', body: '{{units}} × {{group}} {{component}} for {{patient}} ({{code}}). Please respond.' },
  { key: 'bloodbank.cancelled', to: 'blood_bank', service: 'blood', title: 'Request cancelled', body: '{{code}} ({{units}} × {{group}}) was cancelled by the requester.{{returned}}' },
  // Ayushman card (to the customer)
  { key: 'ayushman.submitted', to: 'customer', service: 'ayushman', title: 'Ayushman card sent for verification', body: 'We’ve received your card. Verification usually takes a few hours.' },
  { key: 'ayushman.verified', to: 'customer', service: 'ayushman', title: 'Ayushman card verified', body: 'Your card is verified. You can now request admission at empanelled hospitals.' },
  { key: 'ayushman.rejected', to: 'customer', service: 'ayushman', title: 'Please check your Ayushman card', body: '{{reason}}' },
  // Hospital admission (to the customer)
  { key: 'hospital.request_accepted', to: 'customer', service: 'hospital', title: 'Admission confirmed', body: '{{hospital}} can admit you on {{date}}{{department}}. Request {{code}}.' },
  { key: 'hospital.request_declined', to: 'customer', service: 'hospital', title: 'Hospital couldn’t admit you', body: '{{hospital}} couldn’t take request {{code}}. {{reason}} Try another hospital.' },
  { key: 'hospital.admitted', to: 'customer', service: 'hospital', title: 'Admitted', body: '{{hospital}} has marked you admitted for {{code}}. Wishing you a quick recovery.' },
  // Hospital panel (to the hospital)
  { key: 'hospital.request_new', to: 'hospital', service: 'hospital', title: 'New admission request · {{urgency}}', body: '{{patient}} needs {{speciality}} {{date}} ({{code}}). Please respond.' },
  { key: 'hospital.request_cancelled', to: 'hospital', service: 'hospital', title: 'Request cancelled', body: '{{code}} for {{patient}} was cancelled by the requester.' },
  // Money & accounts
  { key: 'payment.received', to: 'customer', service: 'payment', title: 'Payment received', body: 'We received {{amount}} for {{code}}. Thank you.' },
  { key: 'membership.activated', to: 'customer', service: 'membership', title: 'Membership active', body: 'Your Lifeline 360 {{plan}} membership is active until {{until}}.' },
  { key: 'membership.expiring', to: 'customer', service: 'membership', title: 'Membership ends soon', body: 'Your membership ends on {{until}}. Renew to keep your benefits.' },
  { key: 'partner.approved', to: 'partner', service: 'account', title: 'Account verified', body: 'Welcome to Lifeline 360! You can start taking work now.' },
  { key: 'partner.rejected', to: 'partner', service: 'account', title: 'Please check your documents', body: '{{reason}}' },
  { key: 'partner.payout', to: 'partner', service: 'payment', title: 'Payout sent', body: '{{amount}} was sent to your bank account. Reference {{reference}}.' },
]

export const TEMPLATE_KEYS = NOTIFICATION_TEMPLATES.map((t) => t.key)
