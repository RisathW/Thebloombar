# The Bloom Bar website: developer brief

**Prepared:** 11 December 2026
**Client:** The Bloom Bar (fresh flowers from Matara, Sri Lanka)
**Contacts for questions:** Ramudi & Visith
**What we give you:** the finished design and front end as one HTML file, plus the logo and brand files.
**What we need from you:** turn it into a live, secure online store with card payments, and keep it running.

---

## 1. What's in this package

| File | What it is |
|---|---|
| `index.html` | The complete website: layout, styles, scripts, logo and bouquet drawings are all inside this one file. It opens and works offline in any browser. |
| `assets/logo/` | Final logo in SVG and PNG (main, no tagline, white on rose, profile picture versions). |
| `assets/pattern/` | Rose and cream brand patterns and the ribbon graphic (SVG and PNG). |
| `assets/social/fb-cover.png` | Can be used as a starting point for the social share image. |
| `DEVELOPER-BRIEF.md` | This document. |

The only external file the page loads is **Google Fonts** (Cormorant Garamond 500/600 and Jost 400/500). Everything else is inline.

**Please keep the design exactly as it is.** The colours, fonts, spacing, wording and animations are approved by the client. If something needs to change for technical reasons, check with us first.

---

## 2. How the page works today

It's a single-page store with these sections, top to bottom:

1. **Hero slideshow** with 5 slides that fade every 6.5 s (pauses on hover/focus, dots, arrows, swipe, respects reduced motion).
2. **Bouquets** (`#bouquets`), filtered by feeling ("I love you", "I'm sorry", "For Amma"…).
3. **Find your bouquet** quiz (`#find`).
4. **Make your own** bouquet builder (`#make`): customers mix flowers stem by stem, add touches (baby's breath, eucalyptus, fern, wax flowers) and pick a paper.
5. **Flower meanings** (`#meanings`), **Special days** (`#days`).
6. **Weddings & events** enquiry form (`#weddings`).
7. **Love notes** wall (`#notes`), **Reels** placeholders (`#reels`), **Our story** (`#story`), **FAQ + contact** (`#contact`).
8. **Order drawer**: basket, delivery area with fee, date and time slot, sender, recipient, address, card message with live preview, payment method.

**Ordering today:** the basket lives in the browser (`localStorage` key `bloombar-cart`). When the customer presses send, the page builds a text message with the whole order and opens WhatsApp (`wa.me/94705172767`). There is **no back end yet**.

**All business data is in one config block** at the top of the `<script>` (search for `const CONTACT`):

| Constant | Holds |
|---|---|
| `CONTACT` | WhatsApp, phone, Instagram, Facebook, email |
| `CUTOFF_HOUR` | Same-day delivery cutoff (14 = 2 PM, Colombo time) |
| `ROSE`, `STEMS`, `TOUCHES`, `WRAPFEE`, `MAX_STEMS` | Bouquet builder flowers and prices |
| `AREAS` | Delivery areas: `[area, fee in LKR, district]` (Matara, Galle, Colombo districts) |
| `PRODUCTS` | Bouquets shown in the shop (**still sample items**, see section 5) |
| `SLIDES`, `FAQ`, `SERVICES`, `MEAN`, `NOTES`, `REELS` | Hero slides, FAQ answers, wedding services, flower meanings, love notes, reels |
| `MUSIC_URL` | Optional background music file (off by default) |

---

## 3. What we need you to do

### A. Domain, hosting and security (must have)
- [ ] Register the domain (to confirm with us, e.g. `thebloombar.lk`) in the **client's name**, and give us the login.
- [ ] Host the site on fast, reliable hosting with a Sri Lanka/Asia-friendly CDN.
- [ ] HTTPS everywhere (SSL certificate, auto renew, redirect http → https and www → one version).
- [ ] Set up business email on the domain if we ask for it (e.g. hello@…).
- [ ] Daily backups and uptime monitoring.

### B. Card payments with PayHere (must have)
We want **online card payments** added next to the existing **cash on delivery** and **bank transfer** options.

- [ ] Help us open a PayHere merchant account (we apply; you integrate).
- [ ] Integrate the **PayHere Checkout API**:
  - Live: `https://www.payhere.lk/pay/checkout`, sandbox: `https://sandbox.payhere.lk/pay/checkout`.
  - The `hash` must be generated **on the server** (uppercase MD5 of merchant_id + order_id + amount with 2 decimals + currency + uppercase MD5 of merchant secret). **Never put the merchant secret in the browser.**
  - Build a `notify_url` endpoint that checks `md5sig` and only marks an order **paid** when it matches and `status_code` is `2`.
  - Register our domain under PayHere *Integrations* to get the domain's merchant secret.
  - Docs: https://support.payhere.lk/api-&-mobile-sdk/checkout-api
- [ ] Add "Card payment" to the payment dropdown (`#oPay`) and replace the line "Secure card payments on our website are coming soon" once it is live. Also update the FAQ answer "How do I pay?".
- [ ] Payment flow: customer fills the order drawer → order saved on the server with a unique order ID → if card, go to PayHere → success page shows a soft thank-you and the order ID; cancel page brings them back to their basket.
- [ ] **Recalculate every price on the server** from the price list. Never trust the amount sent by the browser.
- [ ] Bank transfer: after ordering, show our bank details (we'll send them) and ask the customer to send the slip on WhatsApp.
- [ ] Cash on delivery stays as it is.

> **Weddings and events must never have online checkout.** The wedding form only sends an enquiry. We reply with a personal quote and arrange payment directly with the couple. Keep it that way.

### C. Order handling (must have)
- [ ] Save every order in a small database (or at minimum a Google Sheet) with: order ID, date/time, items (including builder mixes), delivery area and fee, delivery date and time slot, sender, recipient, address, card message, payment method, payment status.
- [ ] Notify us instantly for every new order: email plus a WhatsApp message to **070 517 2767** (or keep the current "open WhatsApp with the order" button as the customer's confirmation step).
- [ ] Send the customer a confirmation (on screen, and by SMS or email if they give one).
- [ ] Simple admin view (password protected) where we can see orders and mark them confirmed, out for delivery, delivered.
- [ ] If possible, add orders to our operations Google Sheet automatically (we'll share access and the column layout).
- [ ] Wedding enquiries: save them too and notify us the same way.
- [ ] Spam protection on both forms (honeypot or Cloudflare Turnstile/reCAPTCHA).

### D. Delivery rules
- [ ] We deliver across the **Colombo, Galle and Matara districts**. Areas and fees live in `AREAS`; fees are **samples**, we'll send the real ones.
- [ ] Same-day countdown uses Colombo time and a 2 PM cutoff (`CUTOFF_HOUR`). Same-day currently says "in Matara"; we'll confirm the rules for Galle and Colombo.
- [ ] Block delivery dates in the past and on days we close (we'll give you a list), and handle "sold out" days for big seasons like Valentine's.

### E. Content updates
- [ ] Replace the sample `PRODUCTS` with our real menu (section 5) when we approve the final prices.
- [ ] Add real photos and reels when we send them: bouquet photos in the shop cards and hero slides, Instagram reels in `#reels`, real customer moments in `#notes`. Compress images (WebP/AVIF, lazy loading).
- [ ] Add Facebook / TikTok links in `CONTACT` when we send them.
- [ ] Optional: move the menu, prices and areas into a simple admin or JSON file so we can update them without editing code.

### F. SEO, sharing and analytics
- [ ] Add `<meta name="description">`, Open Graph and Twitter tags, and a share image (1200×630) using our brand.
- [ ] Favicon set and Apple touch icon from `assets/logo/bloom-bar-profile-pic.png`.
- [ ] Structured data: `Florist` / `LocalBusiness` with name, WhatsApp number, Instagram and service areas (no street address yet).
- [ ] `sitemap.xml`, `robots.txt`, Google Search Console, Google Business Profile link.
- [ ] Google Analytics 4 and Meta Pixel, with events for: add to basket, open order, send order, start card payment, payment success, wedding enquiry.
- [ ] Privacy policy, terms and refund/replacement policy pages (we'll approve the wording), and a cookie notice if analytics needs it.

### G. Quality checks before launch
- [ ] Test on real phones first (most customers will be on mobile): Android Chrome, iPhone Safari, small screens (360 px) and large desktops.
- [ ] Test every flow: shop → basket → each payment method; builder mixes; quiz; wedding enquiry; WhatsApp links.
- [ ] PayHere sandbox tests for success, cancel and failure, then one real small payment on live.
- [ ] Page speed: aim for 90+ on Lighthouse mobile; fonts with `display=swap` (already set).
- [ ] Accessibility: keyboard use, focus styles and alt text kept as built (labels and ARIA are already in place).

---

## 4. Rules to keep (please don't change)

- Brand colours: Bloom Rose `#9B2C4B` (page background), Petal Cream `#FBF6F0`, Blush `#F6D9DF`, Deep Rose `#7A1F39`, Stem Ink `#2E2A2B`, Leaf Sage `#5E7D63` (leaves only, never as a background), Sunshine `#E8A922` (flower centres and small dots only, never text).
- Fonts: Cormorant Garamond (headlines) and Jost (body and labels).
- Tone: soft, warm, feelings first, elegant and premium. No loud sale banners, pop-ups or pushy discount messages.
- The founders are always written **"Ramudi & Visith"** (Ramudi first). Their names appear only on the website.
- The physical shop is **"opening soon"**. Never show an opening date or month.
- Don't add any business names, contact details, reviews or testimonials that we haven't given you.

---

## 5. Real menu (draft prices, LKR, to be confirmed by Ramudi)

| Section | Bouquets |
|---|---|
| Love | One Rose 750 · Classic Six 3,500 · Forever Yours (12 red) 6,500 · Rose Keepsake Box (16) from 7,500 · Blush Promise 3,500 |
| Gentle words | Little Sorry 2,000 · For Amma 3,000 · Pure Grace (lilies + white roses) 4,500 · Welcome Home 4,500 · Hello Little One 4,000 |
| Little joys | Happy Heart 2,500 · Sunshine Hug 3,000 · Little Cheers 3,000 · Tiny Hooray 1,500 |
| Proud moments | Proud of You 3,500 · Graduation Glow 4,500 · Grand Success from 8,000 (1 day notice) · Orchid Garland 3,500 |
| Rare blooms | Orchid Muse 5,000 · Island Love (anthuriums) 4,500 · Tulip Dream from 8,000 (pre-order 3 days) |

Some items need notice or pre-order, so please support a "needs X days' notice" rule per item.

---

## 6. Still to come from us

- Domain name choice and who pays for hosting
- PayHere account details and bank account details for transfers
- Final menu prices and real delivery fees per area
- Real photos and reels
- Facebook / TikTok links, business email
- Same-day delivery rules for Galle and Colombo, and closed days

## 7. What we'd like back from you

1. A short plan with your timeline and cost (hosting, domain, PayHere, admin).
2. A staging link to review before anything goes live.
3. Handover: all logins (domain, hosting, PayHere, analytics, admin) in the client's name, and short notes on how to update prices, areas and photos.
