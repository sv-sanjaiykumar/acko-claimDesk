// Help & support: FAQs and contact information.

import { CircleHelp, Mail, PhoneCall, FileText } from 'lucide-react'
import { Link } from 'react-router-dom'

const FAQS = [
  {
    q: 'What documents do I need to file a claim?',
    a: 'It depends on the claim type: accident needs your RC, driving licence, repair estimate and photos of the damage. Theft additionally needs an FIR copy and both car keys. Flood and glass claims need RC, photos and the repair estimate. You can file first and upload the rest later.',
  },
  {
    q: 'What is a network garage?',
    a: 'Network garages are tied up with us for cashless repair — you don\'t pay upfront. At non-network garages you pay the bill first and we reimburse you.',
  },
  {
    q: 'What is the deductible?',
    a: 'The compulsory deductible is ₹1,000 — the part of every claim you bear yourself. It is subtracted from your payout.',
  },
  {
    q: 'Will claiming affect my no-claim bonus?',
    a: 'Yes. If a claim is paid, your no-claim bonus at the next renewal drops to 0%. For small repairs it can sometimes cost less to pay out of pocket — we will tell you when that\'s the case.',
  },
  {
    q: 'What does zero depreciation mean?',
    a: 'With the zero-dep add-on, we don\'t cut the claim for part depreciation — but only for your first 2 approved claims in a policy year.',
  },
  {
    q: 'How long does a claim take?',
    'a': 'Straightforward claims at network garages can be fast-tracked. If we need documents, the clock pauses until we receive them — uploading promptly keeps things moving.',
  },
]

export default function SupportPage() {
  return (
    <main className="page">
      <h1>Help & support</h1>

      <section className="card">
        <h2><CircleHelp size={18} strokeWidth={2} aria-hidden="true" /> Frequently asked questions</h2>
        <div className="faq-list">
          {FAQS.map((faq) => (
            <details key={faq.q} className="faq-item">
              <summary>{faq.q}</summary>
              <p>{faq.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Contact us</h2>
        <ul className="contact-list">
          <li><Mail size={16} aria-hidden="true" /> claims@suredeal-insure.example</li>
          <li><PhoneCall size={16} aria-hidden="true" /> 1800-000-000 (toll free, 24×7)</li>
        </ul>
      </section>

      <section className="card">
        <h2>Claim-related help</h2>
        <p className="hint">Need to see where your claim stands or upload a missing document?</p>
        <div className="button-row">
          <Link to="/claims" className="btn btn-ghost">My claims</Link>
          <Link to="/track" className="btn btn-secondary"><FileText size={16} strokeWidth={2} /> Track a claim</Link>
        </div>
      </section>
    </main>
  )
}
