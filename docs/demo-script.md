# LetGo — final hackathon demo recording plan

Target 2:50; hard maximum 3:00. Record individual iPhone screen clips with narration, then trim and combine. Use two independent anonymous sessions for the product demonstration. Hide notifications, personal email details, addresses and unrelated account information. Use a neutral household item and a photo without sensitive location metadata.

| Time | Screen | Narration |
|---|---|---|
| 0:00–0:12 | Actual Craigslist free listings | I regularly give away things I no longer need on Craigslist. These are my actual listings. Everything here is free. |
| 0:12–0:22 | Dedicated Craigslist inbox; redacted messages | But look at how many emails I exchange just to give these things away. Sometimes giving something away takes more effort than throwing it away. |
| 0:22–0:28 | Open LetGo | That's why I built LetGo. Give more. Waste less. Including your time. |
| 0:28–1:05 | Phone A: Give, capture a real photo, publish | With LetGo, I take a photo. That's it. No forms, no typing, no registration form. Muse Ember generates the item information in the background, so publishing does not have to wait for AI. |
| 1:05–1:40 | Phone B: Find, nearby band, photo, generated title/category/tags, Claim | On another phone, a neighbor can discover the item nearby. These are approximate distance estimates. Ember generated this information from the photo alone. I can claim the item with a tap, and the database prevents duplicate active claims. |
| 1:40–2:00 | Me, claimed badge; giver marks picked up after prearranged handoff | Both users can track their activity. After a prearranged handoff, the giver marks the item as picked up. Private pickup coordination is the next step; it is not part of this prototype. |
| 2:00–2:35 | Architecture and model evidence, or prepared static cards | Next.js, Supabase and Muse Ember power this experience. Anonymous authentication and atomic database operations manage the lifecycle. Affordable multimodal inference replaces manual listing work, even when the item has no resale value. |
| 2:35–2:50 | Actual billing evidence and LetGo branding | I built this as a solo developer using Muse Code and Muse Ember, within the ten-dollar hackathon budget. The goal is to make giving something away as easy as throwing it away. LetGo. Give more. Waste less. Including your time. |

## Recording gates

- Verify live Give / Find / Me with independent sessions; ensure generated metadata actually appears.
- Do not claim automated physical pickup or elimination of all messaging. Show only actual functionality; label any edited waiting time.
- Avoid real private email addresses, names, location coordinates, tokens, dashboard secrets or browser storage identifiers.
- Use verified inference usage if presenting cost per item; otherwise omit numerical runtime estimates. Final billing screenshot must reflect actual total hackathon spend after demo calls.
- Keep below the remaining API allowance; stop paid inference after controlled testing. Do not run extra Muse CLI sessions for cosmetic changes.
- Upload the finished video and verify judges can view it without authentication or access requests.
