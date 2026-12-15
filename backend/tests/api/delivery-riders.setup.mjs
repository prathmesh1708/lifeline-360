// Creates approved medicine delivery riders for the delivery test (KYC itself is covered by p4).
const mongoose = (await import('mongoose')).default
const { upsertAccount } = await import('../../src/models/auth/accounts.js')
const { Partner } = await import('../../src/models/partners/index.js')
await mongoose.connect(process.env.MONGODB_URI)
// Near / mid / far are all inside the 20 km radius of the seeded CP pharmacy.
const riders = [
  ['+919805000001', 'Ravi Near', 'DL05RD0001'],
  ['+919805000002', 'Sita Mid', 'DL05RD0002'],
  ['+919805000003', 'Tarun Far', 'DL05RD0003'],
  ['+919805000099', 'Pending Rider', 'DL05RD0099'],
]
for (const [phone, name, plate] of riders) {
  const user = await upsertAccount('medicine_delivery', phone, { name })
  await Partner.findOneAndUpdate(
    { user: user._id, role: 'medicine_delivery' },
    {
      $set: {
        status: name.includes('Pending') ? 'pending' : 'approved',
        displayName: name,
        city: 'New Delhi',
        area: 'CP',
        profileCompleted: true,
        details: { dob: '1995-04-02', vehicle: { kind: 'bike', plate, model: 'Splendor' } },
        approvedAt: new Date(),
      },
    },
    { upsert: true }
  )
}
console.log('delivery riders ready')
await mongoose.disconnect()
