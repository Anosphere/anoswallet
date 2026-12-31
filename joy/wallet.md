# The anoPod wallet: how it works

This file describes how the wallet works, part by part: what each thing is for, its stages, who can do what in each stage, where it shows, its waits and limits, and what cannot be undone. Its last part is a short list of known troubles.

How names are written here. Words in double quotes are exactly what the wallet shows in English. Square brackets right after them hold the same name in Thai, as the wallet shows it. Buttons, links, menu entries, page names, choices and the stages of a trade or a transfer have their Thai name at their first mention in each part. Other labels and whole sentences are in English only: the Thai wallet says the same in Thai words that this file does not hold. Joy, DAO, anoPod, anoBox, keeper, anoShare, anoCircle, anoCut and joyChat read the same in Thai, and so do the two words of a business, pending anoCheck and anoChecked. In a quoted name the letter N stands for a number.

## The wallet in short

- The wallet is the web app in which a member uses their anoPod. Each person gets an anoPod. It has a public profile (a username, a first and a last name, and a selfie), one or more passkeys, anos accounts, chats, marketplace listings and cases, the sites it follows, its anoBox with its folders, its keepers, and one site of its own when the person created one.
- A business pod is an anoPod for a business, at an address of its own with a passkey of its own. Two moderators approve it: no seed vouches for it. It has what a personal anoPod has but for keepers, and besides a license, a site, pay buttons with the account that receives, and the payments made on its site.
- There is no password. A member logs in with a passkey.
- Anos are counted on the ledger, which the validators keep. A member's anos are in anos accounts. Everything that moves anos goes to the validators and is signed with the account's keys, which the member's passkey opens. After a lost passkey a recovery moves the anos another way.
- Chats, listings, cases, the votes of the DAO and the profile are kept by the masterPod. None of them holds anos. A chat or a listing can go away while anos stay where the ledger has them.
- The masterPod also keeps what sites are made of. It can read a site's few lines and a business's posts, a post's words also after it was deleted or taken down; who follows which site since when, and who asked to follow a person's site; the reports about a business; a member's folders with their names, which posts the member moved or deleted in the anoBox, and how far the member has seen it; who likes which post; who commented under which post and when, and a comment's words on a business's site, also after it was deleted or taken down; a business's pay buttons and the account it picked; and each payment on a site: who paid which business, from which account into which, how much, when, what for and how many, and whether it is complete. Of a personal site it reads who has one, its few lines, and when each post was written and changed, with how many pictures of which sizes. It keeps and cannot read a personal post's words and stored pictures, each follower's wrapped copy of the site's key, and a comment's words on a personal site. Of a plain send from the Wallet page it keeps nothing, unless the member puts a note on it.
- The wallet has no page that changes the username, the name or the selfie after the anoPod is made.
- The wallet shows English or Thai. It follows the first language of the browser: Thai when that is Thai, English otherwise. In Thai, the first page has the button "Switch to English" under its card. That choice lasts until the page is loaded again.
- An amount of anos has up to six decimals. An account id is 64 characters, the digits 0 to 9 and the letters a to f. The wallet often shows an id in short form, with a button beside it that copies the whole id.
- The wallet has four editions, each at an address of its own: the wallet itself, the business edition for business pods, and one each for attestors and moderators, with extra pages for their work. Of those pages only the moderators' page for business pods is described here, at the end of the part on a business pod.

## The top bar, the menu and Home

The top bar, from left to right: on a phone the menu button with three lines; the name "anoPod", or "Business" [ธุรกิจ] at the business address, which leads to Home once setup is complete; the button "Update" [อัปเดต], only while a newer version of the wallet is ready; the member's username; the button "Lock" [ล็อก].

The menu stands at the side on a computer and opens with the menu button on a phone. Its entries, in order, once setup is complete:

- "Home" [หน้าหลัก]
- "Wallet" [กระเป๋าเงิน]: the anos accounts
- "anoPod", only for a personal anoPod: what the anoPod holds for the member, keepers, anoTools and anoCloudTools
- "License" [ใบอนุญาต] and "Payments" [การชำระเงิน], only for a business pod
- "Cases" [เคส]: the member's side of the cases that attestors work on
- "Chat" [แชท], with the number of unread chats
- "anoBox", with the number of posts that arrived since the member last opened it
- "Sites" [ไซต์]: the sites of businesses and of people
- "Events" [อีเวนต์]: the events that members make, with a dot while an event that the member made or is coming to is about to begin or running
- "Joy": a screen with two icons, "anoCut", the wallet's video editor, and "joyChat", the chat with Joy, the wallet's AI
- "Marketplace" [ตลาด]
- "DAO"
- "Account" [บัญชี]: recovery selfie and details, passkeys, public ledger id, sound, security alerts
- "Help" [ความช่วยเหลือ]: the member asks the moderators for help
- "Notifications" [การแจ้งเตือน], with the number of unread ones
- "Vouch requests" [คำขอรับรอง], only for a seed or a super seed
- "Log" [บันทึก]

Until a member is vouched the menu holds "Vouching" [การรับรอง], which for a business pod reads "Approval" [การอนุมัติ], and until setup is complete "Identity" [ตัวตน] and "Setup" [ตั้งค่า], with "Notifications" and "Log".

Home shows a greeting, the list "Things to do" [สิ่งที่ต้องทำ], three short lists and one tile for each menu entry except Home and Log. It shows no balance card and no anos: those are on the Wallet page.

- "Things to do" holds links for what is open: a business pod's license, a recovery selfie or details to add, a first account to open, an account whose creation did not get through, chat requests, proposals open for the member's vote, an event that the member made or is coming to and that begins within the hour or is running. It has no line for unread chats, for new posts in the anoBox or for unread notifications.
- The three lists stand between it and the tiles, in this order. "anoBox": the three newest posts of the anoBox, each as one line with the site's picture and name, the start of the text and the time. A post of pictures alone reads "1 picture" or "3 pictures", and a person's post that this wallet cannot open "(cannot read)". A post that arrived since the member last opened the anoBox is bold with a dot. "Chat": the chats with unread messages, three at the most, the newest first, each as the Chat page's row. "Notifications": the three newest, each as the Notifications page's row, an unread one bold with a dot.
- Each list's heading is a link to its own page, carries the number of the menu entry and ends with "See all" [ดูทั้งหมด]. A tap on a post's line opens the anoBox, on a chat's line that chat, on a notification's line the Notifications page. Home marks nothing: a number goes when the member opens the anoBox, the chat or the Notifications page.
- A list with nothing in it says so: "Your anoBox is empty. When a site that you follow posts something, it arrives here." with the button "To the Sites page" [ไปที่หน้าไซต์]; "No unread chats."; "No notifications yet."
- Right after a login the one word "Loading" can stand in the place of the lists and the tiles for a moment. A post that arrives while Home is open shows on it by itself within some seconds.

## Logging in, the passkey and Lock

A passkey is what unlocks an anoPod. It is made when the anoPod is made. The device keeps it and opens it with the member's face, fingerprint or screen lock. A passkey made on a phone is kept with the member's Apple or Google account, so another device signed in to the same account has it too. A member can add more passkeys on the Passkeys page.

The first page has the title "Your anoPod" [anoPod ของคุณ], the buttons "Log in" [เข้าสู่ระบบ] and "Create account" [สร้างบัญชี], and the line "Lost your passkey?" with the link "Recover account" [กู้คืนบัญชี]. Below them are two links, "Terms of Service" [ข้อกำหนดการให้บริการ] and "Privacy Policy" [นโยบายความเป็นส่วนตัว]. Each opens its document, a page of anocloud.com, in a new tab.

"Log in" makes the device show its passkeys for the wallet, and the member picks the one with their username. After a login the wallet opens on the first of these that applies: the Vouching page until the member is vouched, or for a business pod its page of the approval; the Identity page until setup is complete; the recovery selfie while none is on file; the recovery details until a photo of an ID and three details are on file; otherwise Home.

When a login fails, the device's own message shows, and under it "No passkey for this site on this device? Create an anoPod instead." That line is only right for a person who has no anoPod. A member whose passkey is on another device logs in there.

A login lives in one browser tab. Its keys are in the page's memory only, so closing the tab or loading the page again ends it. "Lock" [ล็อก] and "Update" [อัปเดต] do the same: both load the wallet again and bring back the first page. Text that was typed and not sent is lost then. Without a connection "Update" does nothing, and "Lock" still ends the login.

A login also ends by itself after some hours, and when the same anoPod logs in again anywhere: on another phone or computer, or in another tab. The wallet then shows the box "You are logged out" [คุณออกจากระบบแล้ว] with the button "OK" [ตกลง] and goes back to the first page.

The passkey is asked for again inside the wallet, each time a member confirms something that an account signs: a send, a stake, a new account, putting anos in escrow, a release, a dispute, a cancel, a fund proposal, a guardian's vote, a business pod's license payment or a payment on a business's site, which is a plain transfer. The wallet says so beforehand: "To confirm, this phone or computer will ask for your passkey, the one you log in with." It has to be the passkey of this login. When the passkey step is not finished or fails, nothing is done, and the reason shows.

Most of these ask in a box that pops up. Such a box closes only by its own two buttons. A tap outside it does nothing. A step back in the browser closes it with nothing done. A fund proposal, a guardian's vote and the cancel of an assisted transfer ask on the page itself, with no box.

## Creating an anoPod

A new member goes through five things in a fixed order. A login brings the member back to where they are in it.

1. The page "Create your anoPod" [สร้าง anoPod ของคุณ], from the button "Create account" [สร้างบัญชี] on the first page. Four steps: the name, the username, a selfie, and the button "Create anoPod" [สร้าง anoPod].
   - A username has 3 to 32 characters: the letters a to z, the digits 0 to 9 and the underscore. The page checks it while it is typed and says whether it is available or taken.
   - The selfie goes on the public profile, so that seeds and friends can recognise the member. It is taken with the camera or picked from the phone's photos.
   - Above the button are two boxes to tick, and the button stays off until both are ticked. The first says that the member agrees to the "Terms of Service" [ข้อกำหนดการให้บริการ] and has read the "Privacy Policy" [นโยบายความเป็นส่วนตัว]; the two names are links, and each opens its document in a new tab. The second says "I am at least 18 years old, and I am an adult under the law of the place where I live."
   - "Create anoPod" makes the passkey, with the device's screen lock or biometrics. Then "Continue" [ดำเนินการต่อ] leads to vouching.
2. Vouching, on the page "Get vouched" [รับการรับรอง]. Someone who already has an anoPod confirms that they know the new member. It takes two vouches from seeds, or one vouch from a super seed. A seed is someone a super seed has vouched for, and a member whom a super seed vouches for becomes a seed too.
   - The member types a part of the name or of the username of a person they know, and a list of the people who match appears under the box while they type. It holds only people who can vouch, the seeds and super seeds, each with their photo. A tap on one shows that person's card, "Send request" [ส่งคำขอ] sends the request, and the person approves or declines.
   - The page checks every few seconds and changes by itself, so the member can close the wallet and come back later. A decline shows under Notifications, and the member asks someone else.
   - A seed finds the requests on the page "Vouch requests" [คำขอรับรอง], each with "Approve" [อนุมัติ] and "Decline" [ปฏิเสธ], and should approve only someone they know. The wallet has nothing that takes a vouch back.
3. The public ledger id, on the page "Your public ledger id" [รหัสตัวตนสาธารณะของคุณ] (menu entry "Identity" [ตัวตน]). The member types their birth record: first name, last name, father's first and last name, mother's first name and maiden name, city of birth, country of birth and date of birth. The father's and the mother's names and the city can be set to "Unknown" [ไม่ทราบ].
   - What it is for: the wallet turns the record into a one-way hash on the device. If the member is ever locked out, they type the same record again on a new device, and that is how their anoPod is found. The answers themselves are not stored and not sent.
   - The page first says why, and the member ticks "I understand this record can never be deleted" [ฉันเข้าใจว่าบันทึกนี้ไม่สามารถลบได้เลย]. After the form the member checks every answer and presses "All information is correct" [ข้อมูลทั้งหมดถูกต้อง].
   - Until setup is complete the record is only in the page's memory. A member who logs in again before that types it again, and can still change it. Once setup is complete it cannot be undone or changed, and the record made from it can never be deleted. Later, on the Public ledger id page under Account, a member can type the record again and see whether it gives the same id.
4. Setup, on the page "Setup" [ตั้งค่า]. "Start" [เริ่ม] runs a list of steps by itself: the member's keys are made on the device, and the secret that a recovery needs is split among the keyholders. The device may ask for the passkey once more. When a step fails, "Retry" [ลองอีกครั้ง] starts over.
   - On an Android phone the page then recommends Google's Advanced Protection for the Google account that keeps the passkey, and the member chooses "I turned it on" [ฉันเปิดใช้แล้ว] or "Skip for now" [ข้ามไปก่อน]. A member who skipped it finds it again on Home, as "Protect your passkey" [ปกป้องพาสคีย์ของคุณ].
5. The recovery selfie and the recovery details, described under the Account page. A login keeps opening them until a selfie, a photo of an ID and three details are on file. The rest of the wallet can be used meanwhile through the menu.

## A business pod

A business pod is an anoPod for a business: a person who runs a business as themselves, such as a freelancer, a coach, a blogger or a shop owner, or a business registered with a government. It has its own passkey, username and anos accounts, and is separate from the person's personal anoPod. The business's name shows where a person's first and last name show. Once set up, its wallet has everything a personal wallet has but the anoPod page with its keepers, and besides the menu entries "License" [ใบอนุญาต] and "Payments" [การชำระเงิน] and a site of its own, which the next parts tell. It has no personal site.

It is used at the business address, business.wallet.anocloud.com, never at the personal wallet's address. The business address has passkeys of its own: the business pod's passkey does not show at the personal wallet, and a personal anoPod's passkey does not work at the business address. The first page there has the buttons "Log in" [เข้าสู่ระบบ] and "Create business pod" [สร้าง business pod].

It is made in this order:

1. First the person needs a personal anoPod whose setup is complete: a moderator will write to them there.
2. "Create business pod" opens a page with four steps: the business (its kind, name, country and, if registered, its registration number), a username, a picture (the logo, or a photo of the person), and the button "Create business pod", which makes the passkey. Above that button are the same two boxes to tick as on a person's page, and the button stays off until both are ticked. The kind, the name, the country and the registration number cannot be changed later.
3. The approval, on the page "Get your business pod approved" [ขออนุมัติ business pod ของคุณ] (menu entry "Approval" [การอนุมัติ]). No seed vouches for a business pod: two moderators approve it. The person types the username of their own personal anoPod, presses "Search" [ค้นหา], checks that the photo and the name are theirs, and presses the button "This is me. Send the request." [นี่คือฉัน ส่งคำขอ] The page then counts how many of the 2 moderators have approved.
   - What to expect, as the page says it: a moderator sends a chat request to that personal anoPod, and the person logs in to the personal wallet, opens Chat and accepts it. The moderator may ask questions or set up a video call, and may ask to see an ID or the business's paperwork there. A moderator's username starts with the word moderator, and a moderator never asks for anos.
   - A request cannot be changed or taken back, also not when the wrong anoPod was named. One moderator can decline it, and then the person can ask again.
   - The page changes by itself. A notification tells the business pod of the first approval, of a decline and of the second approval, and each leads to this page.
   - A business that was just approved is "pending anoCheck" for three months and then becomes "anoChecked".
4. The public ledger id, on the page "Your public ledger id" [รหัสตัวตนสาธารณะของคุณ], only after the approval. The birth record is that of the person who runs the business, with the same answers as for the personal anoPod. With the business's name and the personal anoPod it makes the business pod's own public ledger id.
5. Setup, then the recovery selfie and details, as for a person. The selfie and the ID are the person's. The walkthrough has one step more, "Business paperwork": photos of the business's registration paper or license. A registered business needs at least one at its first visit. A person who runs the business as themselves adds a license or a permit if there is one.

A lost passkey: "Recover account" [กู้คืนบัญชี] on the first page of the business address works as for a person. Its first step asks for two things more than the birth record: the business's name as it was typed at the start, and the username of the personal anoPod that was named to the moderators.

### For a moderator: the page Business pods

The moderator edition of the wallet has the menu entry "Business pods" [Business pod].

- The requests: a card for each business pod that asks, the oldest first, with the business and the person behind it. "Chat with this person" [แชทกับบุคคลนี้] opens a private chat with that person. "Approve" [อนุมัติ] is one tap, and it takes two moderators. "Decline" [ปฏิเสธ] asks once and takes one: the business pod is told and can ask again. A moderator cannot approve a request that names their own anoPod, nor give both approvals.
- "Reports", under the requests: what people sent with "Report business" [รายงานธุรกิจ] on a business's site. A card shows the business with the button "Open the site" [เปิดไซต์], the person behind it, the sender, the report's words, and how many earlier reports were upheld and dismissed. One moderator closes a report, with "Uphold" [ตัดสินว่ามีมูล] or "Dismiss" [ยกคำร้อง], each after a box that asks. Upheld: the business's three months as "pending anoCheck" start again, the business is told, and it cannot be taken back. Dismissed: nothing changes for the business. Either way the sender is told how it was closed, and the business is never told who sent it. A moderator cannot close a report that the moderator or the moderator's own business pod sent, and is not shown one about the moderator's own business.
- On a business's site a moderator has "Take down" [นำออก] on each post, and on each comment that the moderator neither wrote nor owns the site of. It asks once and cannot be taken back. A post that was taken down is seen by nobody but the business, which is told. A comment goes with its replies, and nobody is told.
- On a personal site a moderator has only what everybody has, "Ask to follow" [ขอติดตาม] and "Refresh" [รีเฟรช]. No report reaches one, nothing of one can be taken down, and a moderator reads its posts only as a follower that its owner approved.
- Pay buttons show to a moderator as to everybody. None has "Take down", nothing checks a pay button's words, and no moderator can read a business's payments. A person who finds a pay button's words wrong has "Report business".

## A business pod's license

A business pod is active while its license is paid. It is the business pod's own license in the anoSphere, not a license or a permit of the business. It is paid in anos, by the month, from a spending account of the business pod, into the fund, and it is not given back.

- One month costs 1 anos today. The price can change, and the page says what a month costs. Months that are paid stay paid.
- It is paid for 1 to 12 whole months at a time, at most 12 months ahead.
- What it brings: with its first paid license the business gets its site. While the license is paid, the business can post there, be paid there, and make and change pay buttons. When it runs out, the site stays up and says that the business is not active. The parts on sites, on comments and on paying say what it cannot do then. It can still log in, hold and send anos, chat and use the rest of the wallet.

The page "Business license" [ใบอนุญาตธุรกิจ], menu entry "License" [ใบอนุญาต], right after "Wallet" [กระเป๋าเงิน]. From the top:

- A line that says whether the license is active and until when, or that none was paid yet, or when it ran out.
- The price: "One month costs N anos."
- Under "Pay": the boxes "Months" and "Pay from", a line with what the pick costs and until which day the license is then paid, and the button "Pay N anos" [ชำระ N anos]. Its box, "Pay N anos for the business license?", says "The anos go into the fund. A license payment is not given back." The box's button asks for the passkey.
- While a payment is on its way, a line says so and the page offers no second one. A payment that is not written after about six minutes is dropped, and nothing leaves the account. At the end the page says that the license is paid and until when, or that the payment was not written and nothing left the account.
- "License payments": each payment with its day, its amount and the months it bought.

The first payment: a new business pod holds no anos. The member opens a spending account on the business pod's Wallet page, sends anos to that account's id, for example from their personal wallet, and pays here. Until there is such an account the page says so, with the button "To the Wallet page" [ไปที่หน้ากระเป๋าเงิน].

The page pays nothing, and says why, when the account holds too little, when a transfer of the account waits to be written or an escrow trade is open in which it sells, when the months would reach more than 12 months ahead, when the price has changed, when no price is set, and when the business pod is not approved yet.

Home's list "Things to do" [สิ่งที่ต้องทำ] tells a business pod "Pay your business license" while the license is not paid, and "Your business license ends in N days" in its last 14 days. Both lead to this page. A license payment stands in the account's transaction history as "Paid to the fund".

## Sites

This part tells a business's site, the next part a person's.

A business has a site from its first paid license on, without making it. Two moderators approved every business that has one. Every anoPod can read a business's site and follow it.

### The Sites page

Menu entry "Sites" [ไซต์], in every wallet, after "Chat" [แชท] and "anoBox". The page says first "A site is the page of a business or of a person in the anoSphere. When you follow a site, what it posts from then on arrives in your anoBox." Under that stand three tabs:

- "Businesses" [ธุรกิจ]: the sites of businesses, with a box that searches by name or username. A row shows the picture, the name, "pending anoCheck" or "anoChecked", how many follow and, while the license is not paid, the words "not active".
- "People" [บุคคล]: the sites of people, with its own search by name or username.
- "Following" [กำลังติดตาม]: the sites the member follows, in up to three lists: "Businesses", "People" and, for the personal sites the member asked to follow, "Waiting for an answer".

A tap on a row opens the site. Each tab has "Refresh" [รีเฟรช], and nothing is read by itself.

### A business's site

From the top:

- The business's picture, name and username; whether it is a registered business or a person who runs the business as themselves; its country.
- "pending anoCheck" or "anoChecked", with the day on which two moderators approved the business. A business is pending anoCheck for three months after its approval. Then it is anoChecked: no moderator has upheld a report about it in the last three months. An upheld report starts the three months again.
- While the license is not paid, a line says that the business is not active and cannot post.
- The Follow row: how many follow, and "Follow" [ติดตาม]. One tap follows, with no request to the business. The row then reads "You follow this site. Its new posts arrive in your anoBox." and has "Unfollow" [เลิกติดตาม], which asks once (see The anoBox for what it does).
- The business's pay buttons (see Paying on a business's site).
- "Report business" [รายงานธุรกิจ], for everybody but the business itself. It opens a box: the member writes what is wrong and presses "Send the report" [ส่งรายงาน]. A moderator reads the report and may write to the member in a chat. One moderator closes it, as upheld or dismissed, and a notification tells the member which. The business is not told who sent it. A member can have one open report about a business at a time.
- "About": the few lines the business wrote about itself.
- "Posts", the newest first, 20 at a time with "Show older" [แสดงรายการเก่ากว่า]: the time, the word "edited" after a change, the text and the pictures. The page reads when it opens and at "Refresh". By itself it reads only when the site goes live (see Live streams).

An address of no site says "There is no such site. A business has a site once two moderators have approved it and it has paid its license for the first time. A person has a site once they have created one."

### For the business: its own site

On the Sites page a business pod has the part "Your site" above the tabs, with the button "Open your site" [เปิดไซต์ของคุณ], or before its first paid license "To the License page" [ไปที่หน้าใบอนุญาต].

On its own site the business has the button "About" [เกี่ยวกับ]. It opens the About page: what the site is, the business's few lines, and "Edit" [แก้ไข], which opens a box of up to 1,000 characters with "Save" [บันทึก]: what the business sells or does, where it is and when it is open. While its license is paid, its site also has:

- "New post": a text of up to 5,000 characters and, with "Add pictures" [เพิ่มรูปภาพ], up to 4 pictures, or with "Add a video" [เพิ่มวิดีโอ] one video of up to five minutes, then "Post" [โพสต์]. A site takes at most 100 posts in 24 hours.
- "Edit" and "Delete" [ลบ] on each post. The first changes the text, not the pictures or the video. The second asks once, and nobody can read the post any more.

The picture check: a program looks at every picture of a post before the post is saved, as it looks at the picture of a public chat room. The page says which picture the check stopped, and mostly why: nudity or sex, violence or a bad injury, or a hate sign. The member takes it off or picks another. When the check does not answer, the post is not saved, and the page asks to try again in a few minutes.

A video in a post, on a business's site and on a personal site: the owner picks one video with "Add a video", writes the text and taps "Post". The upload goes as a video keeper's does: the page shows how far it is, and then says "Your video is uploaded. We are converting and checking it now, and your post will appear on your site when that is done. You can close the wallet." The picture check looks at pictures taken from the video. When it stops one, no post is written: the owner gets a notification, and their own site says why. A posted video shows as a picture with a play button and its length, on the site and in the anoBox, and a tap plays it with the phone's own controls. It is kept at 720 pixels on its shorter side. A member can send 10 videos in 24 hours, to posts and chats together.

While the license is not paid, the business cannot post, change a post or change its few lines. The site stays up and says so, and the business can still delete a post.

A post that a moderator took down is seen by nobody but the business, which is told by a notification. It stays there, marked so, with no button: the business cannot delete it. A report that a moderator upheld starts the three months as "pending anoCheck" again, and the business is told.

## Personal sites

A personal site is a person's own page. A personal anoPod can have one, for nothing and with no license. It cannot be deleted once it is created. Moderators do not check a personal site: it cannot be reported, and nothing of it can be taken down.

Everyone in the anoSphere finds it under "People" [บุคคล] on the Sites page and sees the person's name, username and picture, the words "Personal site" [ไซต์ส่วนตัว], the few lines under "About" and how many follow. Only the owner and the followers that the owner approved can read the posts. Everybody else reads "Only followers can read the posts on this site."

- Creating one: on the Sites page, the part "Your site" has the button "Create your site" [สร้างไซต์ของคุณ]. A box asks first: the name and the picture will stand under People for everyone, and a site cannot be deleted. Afterwards the part has the button "Open your site" [เปิดไซต์ของคุณ].
- Following one: the site's page has "Ask to follow" [ขอติดตาม]. Until the owner answers, a line says so, and the site stands under "Waiting for an answer" on the tab "Following" [กำลังติดตาม]. A request cannot be taken back. A notification tells the member the answer, and after a decline the member can ask again.
- A follower reads the posts on the site's page, the newest first, and gets the new ones in the anoBox. "Unfollow" [เลิกติดตาม] asks once: the member can no longer read the posts, they leave the anoBox, and to follow again the member has to ask again. The member's likes and comments stay on the site, and the member cannot delete them while not following.
- A business pod can ask to follow too. The owner then sees the word "Business" under its name.

For the owner the site's page has, in this order:

- Two buttons under the name. The number of followers opens the followers page. "About" [เกี่ยวกับ] opens the About page: what the site is, the owner's few lines, which everyone who opens the site can read, and "Edit" [แก้ไข], which opens a box with "Save" [บันทึก].
- While someone asks to follow, a line such as "3 people ask to follow your site." It opens the followers page.
- "New post": a text and up to 4 pictures or one video, then "Post" [โพสต์], at most 100 posts in 24 hours. The picture check looks at every picture first, and at pictures taken from a video.
- The posts, each with "Edit" and "Delete" [ลบ].

The followers page, which only the owner sees, has:

- "People who ask to follow", while someone asks: each person with "Approve" [อนุมัติ] and "Decline" [ปฏิเสธ]. An approved person can read every post, the earlier ones too, and gets the new posts in their anoBox. A declined person is told and can ask again.
- "Your followers", 20 at a time with "Show more" [แสดงเพิ่มเติม]: each follower with "Remove" [ลบ], which asks once. A removed follower can no longer read the posts, also not the ones kept in a folder, gets no message about it, and can ask again. Their likes and comments stay: they can no longer delete them, and the owner can delete the comments.

A post's words, pictures and video are stored encrypted, and only the owner and the approved followers get the key. So a page can say that this wallet cannot read something: "The text of this post cannot be read." "This picture cannot be shown." "This video cannot be shown." And in red, to a follower: "This wallet cannot read the posts of this site. Unfollow the site and ask to follow it again: a new approval lets you read them again." For "No chat keys in this tab: unlock again." see the FAQ. One thing differs for a video: to play it, the watcher's wallet hands the masterPod the key of that one video, so the masterPod can open that video while it is watched and for a few minutes after.

Three notifications, in the group "Sites": "Someone asked to follow your site." It is a link to the followers page. "Your request to follow a site was approved." "Your request to follow a site was declined. You can ask again." Each is a link to the site.

Every edition of the wallet has the tab "People" and the personal site's page.

## Likes and comments

Under every post stand two buttons: a thumb with the number of likes, and a speech bubble with the number of comments. They are there on a business's site, on a personal site and in the anoBox. Home shows neither.

- A like: one tap on the thumb likes the post, and a second tap takes the like back. The thumb is grey, and has the wallet's main colour on a tinted ground while the member likes the post. Nobody is told of a like, and nobody is shown who likes a post, only how many do.
- The comments: a tap on the speech bubble opens them under the post, and a second tap closes them. On top is the box "Write a comment" with a send button, and the stickers button of the chat when there are stickers: a tap on a sticker sends it as a comment at once. A line under the box says who can read the comment. Then come the comments, the newest first, 20 at a time, with "Show older comments" [ดูความคิดเห็นที่เก่ากว่า]. Nothing is read by itself, except under a live stream that runs (see Live streams).
- A comment is a text of up to 1,000 characters or one sticker. It has no picture. It cannot be changed, only deleted. One anoPod writes at most 200 comments in 24 hours.
- Who can like and comment: on a business's site every anoPod whose setup is complete, a follower or not. On a personal site the owner and the followers.
- Who can read a comment: on a business's site everyone in the anoSphere, with the writer's name and picture. On a personal site only the owner and the followers, who see the writer's name and picture too.
- "Delete" [ลบ]: a comment's writer has it on their own comment, and the site's own anoPod, a business or a person, on every comment of its site. It asks once and takes the replies under the comment with it. The writer of somebody else's comment is not told.
- "Reply" [ตอบกลับ]: only the site's own anoPod can reply, and only to a comment that is no reply itself. The reply stands under its comment. The first line of a site's own page tells its owner of both.
- A business whose license is not paid writes no comment and no reply on its own site, and has a line in the place of the comment box there. It can still delete a comment there, and others can still like and comment there.

Two notifications, in the group "Sites". "A post on your site has new comments." comes once for a post until the member has opened the Notifications page, and leads to the member's own site. "A site replied to your comment." leads to the site that replied.

When something does not work, the page says so where the member is looking: the member no longer follows the site, or the post is no longer there (the member then presses Refresh); the comment is no longer there; the member has written as many comments as one anoPod can in 24 hours; a comment cannot be read. When the wallet could not see whether a comment was sent, the member looks at the comments before sending it again. When it was sent and does not show yet, the member presses "Retry" [ลองอีกครั้ง] and does not send it again. While the comments are being read, the send button, the stickers and a reply box's button wait. A read with no answer in 15 seconds says so in red, with "Retry".

## Live streams

A live stream is the owner of a site sending the picture of their camera and the sound of their microphone to members who watch, as it happens. A business goes live on its site while its license is paid, and a person on their personal site. A live stream is a post: it arrives in the followers' anoBoxes like every post, and it stays on the site afterwards. Nothing is recorded, so nobody can watch it later.

### Watching a live stream

- The post says "Live now", and under these words is the live picture. It starts by itself, without sound, once it has been on the screen for about a second. Until then, and whenever there is no picture, its place shows the site's own picture.
- A tap on the live picture turns the sound on, and a second tap turns it off. Of two live pictures on the screen only one has its sound on.
- On the live picture stand the number of viewers, such as "37 watching", a loudspeaker, and a button for the whole screen. The whole-screen view turns the sound on and has a button that goes back to the post. The phone's own step back does the same. The view also shows the newest three comments, a sticker as the word "Sticker", and has a box, "Write a comment" [เขียนความคิดเห็น], so that a member writes a comment without leaving the view.
- A member counts as a viewer while any part of the post is on the screen. When the member scrolls the post away, opens another page, switches to another app or locks the phone, the wallet leaves the live stream. The picture starts again, without sound, when it is back on the screen. The sound goes on while the member reads or writes comments under the picture.
- Nobody sees who is watching, the streamer included: only how many are.
- Who can watch: on a business's site every anoPod whose setup is complete. On a personal site only its followers.
- While a wallet is open, the post of a followed site that goes live appears in the anoBox by itself, and the wallet plays its sound once, unless the sound is turned off. On the open page of a site the post appears by itself too. Home's anoBox list shows the post with the words "Live now". A wallet that is not open is told nothing.
- While a live stream runs, the comments under it arrive by themselves: the number goes up, and open comments show a new one within about five seconds.
- A live stream takes 500 viewers. One more reads "This live stream is full." and gets in by itself when there is room.
- "The connection of the live stream was lost. Waiting for it to come back." means that a connection is gone, the streamer's or the member's own. The wallet waits, and the picture comes back by itself when the connection does. When the streamer stays away for two minutes, the live stream ends.
- "The live stream cannot be shown right now." means that the picture could not be fetched. The wallet tries again by itself every half minute while the post is on the screen.
- A play button on the picture's place: one tap starts the picture. It shows when the page was not touched for five minutes and the picture's sound is off, on an iPhone in Low Power Mode, and when the member watches the same live stream in another window.
- While the streamer has the camera off, the place shows the site's picture, and the sound goes on.
- While the streamer shares a screen, the members see the shared screen where the camera's picture was and go on hearing the streamer, together with the shared screen's sound when it has one. When the streamer stops sharing, the camera's picture is back.
- After the end the post says for how long the site was live and how many members watched, such as "Was live for 45 minutes." "112 watched." Members can still like it and comment under it.

### Going live

- On its own site page the owner has "Go live" [ไลฟ์สด] beside "Post" [โพสต์]. It opens a page with the picture of the owner's own camera, a switch for the microphone, a switch for the camera, a box for a few words on what the live stream is about, and "Start the live stream" [เริ่มไลฟ์สด]. The phone asks whether the wallet may use the camera and the microphone, and a live stream needs at least one of the two. Nobody is told anything before the tap on "Start the live stream".
- The words in the box become the post's text. The box can stay empty, and the text can be changed later with "Edit" [แก้ไข].
- The streamer's screen has the whole screen: the owner's own picture, the word "LIVE", how many are watching, the newest three comments, and at the lower edge the microphone, the camera, on a phone the switch between the front and the back camera, on a computer "Share screen" [แชร์หน้าจอ], and a red button.
- "Share screen": the owner picks the whole screen, one window or one browser tab in the browser's own dialog. The viewers then see that and not the camera's picture, and they go on hearing the owner. "Stop sharing" [หยุดแชร์หน้าจอ] brings the camera's picture back.
- The red button asks once and then ends the live stream for everybody. The page then says for how long the owner was live and how many watched.
- When the connection is cut, the screen says "Reconnecting…", and the live stream comes back by itself. When it does not come back, the screen says "The live stream was lost." and has "Back to your live stream" [กลับไปที่ไลฟ์สดของคุณ].
- Leaving the page, closing the wallet and an empty battery do not end the live stream at once. The owner has two minutes to come back: the live stream's post on their own site has "Back to your live stream". After two minutes without the owner the live stream ends by itself. When it has ended, "Back to your live stream" says so and starts no new one.
- "Live streams are not available right now." means that live streams do not work at that moment. "The live stream could not be started." means that the owner's picture and sound did not get through within about 15 seconds. In both cases no post was written, and nobody was told.
- A live stream is one of the 100 posts that a site takes in 24 hours.
- Deleting the post of a running live stream ends it. A moderator can take down the post of a business's live stream, which ends it too, and the business can go live again right away. No moderator can take down a personal site's.
- A personal site's live stream is encrypted on the device, as its posts are: only the owner and the followers can see and hear it. A business's live stream is public, like its posts.

## Paying on a business's site

A person pays a business with anos on the business's site, and the business sees who paid. The anos go from one of the payer's spending accounts to the account that the business picked, as a plain transfer. No fee is taken on a payment today.

### Paying

On a business's site, under the Follow row, stand the business's pay buttons, each with what it is for and what one costs, such as "Noodle soup · 3 anos", and one more button: "Pay another amount" [ชำระจำนวนอื่น], or "Pay" [ชำระ] when the business has no pay button. A site has none while its business has picked no account or its license is not paid, and a personal site never has any.

A tap opens the payment screen, a page of its own, "Pay this business" [ชำระเงินให้ธุรกิจนี้]:

- The business with its picture, name, username and anoCheck word.
- For a pay button: what it is for, what one costs and the box "How many", 1 to 99. For the open Pay: the boxes "What is it for?", up to 100 characters, which can stay empty, and "Amount in anos".
- "You pay as": the payer's own picture, name and username. The business sees them with the payment.
- "Pay from": one of the payer's spending accounts.
- The button "Pay N anos" [ชำระ N anos], and "Refresh" [รีเฟรช].

The button opens a box, "Pay N anos?", with the business, what the payment is for, the account and the payer. Its button asks for the passkey. Then the screen says that the payment is being sent, then that it is on its way, which takes a few seconds. At the end, in the place of the form, it says that the payment is paid and that the business sees it as complete, with the buttons "Back to the site" [กลับไปที่ไซต์] and "Make another payment" [ชำระเงินอีกรายการ].

Three other ends: the payment is written and the anos have arrived, and only the business's page does not show it as complete yet, so the member does nothing; the payment was not written, nothing left the account, and the member can pay again; or the wallet could not see what became of the payment, and the member looks for it on the account's page before paying again.

- The wait goes on while the member is on another page of the wallet, and a wallet makes one payment at a time.
- A reload of the wallet's page forgets a payment that is on its way. Once its transfer is written, it is recorded all the same and stands in the paying account's history: the member looks there before paying again.
- Who can pay: every anoPod whose setup is complete, a business pod too, from a spending account. Nobody pays on their own site. One anoPod starts at most 20 payments in an hour.
- A payer has no list of their payments. Each is a transfer in the paying account's transaction history, with no word of its own.
- A payment cannot be taken back, and there is no refund button. Only the business can send the anos back, from its own Wallet page, as anybody sends.

The screen says so when nobody can pay there: on the member's own site, while the business's license is not paid or it takes no payments on its site, and when the business has taken the pay button away (the member goes back to the site and picks another). Nothing is sent when the business has just changed the pay button or its account (the member presses the button once more), or when the member has started 20 payments in the hour.

### For a business: the Payments page

Menu entry "Payments" [การชำระเงิน], right after "License" [ใบอนุญาต]. The page reads when it opens and at "Refresh". It has three parts:

- "The account that receives": the list "Payments arrive in" holds the business pod's own accounts that are on the ledger, and the choice "No account: nobody can pay on your site" [ไม่มีบัญชี: ไม่มีใครชำระเงินบนไซต์ของคุณได้]. Until the business picks an account, nobody can pay on its site.
- "Pay buttons": each pay button with what it is for, in up to 100 characters, and what one costs, with "Edit" [แก้ไข] and "Delete" [ลบ], and the form of a new one with "Add the button" [เพิ่มปุ่ม]. A site has at most 20. Everyone who opens the site can read them. A payment that was made by a button keeps the words and the amount it was made with. A business with no pay button can still be paid an amount that the payer types.
- "Payments received": each payment with the payer's picture, name and username, what it is for (such as "2 × Noodle soup", or the payer's own words, which show once the payment is complete), when, the transfer's id, the amount, and "Processing: not paid yet" [กำลังดำเนินการ: ยังไม่ได้ชำระ] or "Complete" [เสร็จสมบูรณ์]. The page shows 20 payments, and "Show older" [แสดงรายการเก่ากว่า] brings more. It adds nothing up.

A payment shows as soon as somebody starts it, as Processing. That is NOT paid yet: the business hands nothing over for it. It reads Complete once the validators have written it. A payment that is not complete after ten minutes leaves the list. If it is completed later, it comes back as the first row, and the business is told.

The business is told by one notification, in the group "Sites": "You received a payment on your site." There is one until the business has opened its Notifications page, and a tap on it opens the Payments page.

On its own site the business has, while its license is paid, one line in the place of the pay buttons, which says whether people can pay there, with the link "To the Payments page" [ไปที่หน้าการชำระเงิน].

While the license is not paid, nobody can pay on the site, and the pay buttons do not show there. The business cannot make or change a pay button. It can still delete one, and it can pick the account that receives or take the pick away.

A plain send from the Wallet page to a business's account arrives with no name and shows on no Payments page.

## The anoBox

The anoBox is where the posts of the sites a member follows arrive, the newest first, each whole as on its site. A post arrives when a followed site writes it, so nothing of before the follow arrives. The posts of a personal site arrive from the owner's approval on.

- The menu entry "anoBox" stands after "Chat" [แชท] and before "Sites" [ไซต์] in every wallet. Its number counts the posts that arrived since the member last opened the anoBox, and reads 99+ from a hundred on. Opening the anoBox itself clears it, not a folder that opens after a step back in the browser. No single post is read or unread.
- A new post gives no notification and no sound. A live stream is the exception: the wallet plays its sound once (see Live streams).
- The page reads when it opens, at a tap on a chip and at its buttons, and by itself only when a followed site goes live. While it is open and posts arrive, a line says so, such as "2 new posts have arrived.", with the button "Show" [แสดง].

### The page

- The chips: "anoBox", and one for each folder with how many posts it holds. Under them stand "New folder" [โฟลเดอร์ใหม่] and, with a folder open, "Rename" [เปลี่ยนชื่อ] and "Delete folder" [ลบโฟลเดอร์].
- The posts, 20 at a time, with "Show older" [แสดงรายการเก่ากว่า] and "Refresh" [รีเฟรช]. The posts that arrived since the last visit stand under "New", the rest under "Earlier".
- Above a post stand the site's picture and name, which lead to the site, and the business's anoCheck word, or "Personal site" for a person's site.
- An empty anoBox says so, with the button "To the Sites page" [ไปที่หน้าไซต์].
- A tap on the menu entry while a folder is open shows the anoBox itself. A step back in the browser from a post's site lands in the folder that was open.

### Under each post

- "Move to a folder" [ย้ายไปยังโฟลเดอร์]: a box in the post, with the member's folders. A typed name with "Create and move" [สร้างและย้าย] puts the post into the folder of that name, and makes the folder when there is none of that name.
- "Back to the anoBox" [ย้ายกลับไปที่ anoBox], in a folder, for a post that can go back.
- "Delete" [ลบ]: it asks once. The member will not see the post in the anoBox or in a folder again. There is no trash. The post itself stays on its site, and the box names the site.
- "Unfollow" [เลิกติดตาม]: it asks once, here and on a site's page. The site's posts leave the anoBox, and the ones in folders stay. A follow anew brings only what the site posts from then on. For a personal site the box says more: the member can then no longer read its posts, and a post of it that is kept in a folder says "You no longer follow this site, so you cannot read this post. To read it again, open the site and ask to follow it again." Such a post opens again after a new approval. When the owner removes a follower, the same happens to that follower's anoBox.
- The thumb and the comments, as on the post's site, but for a post that can no longer be read.

### Folders

A folder's name has 1 to 40 characters. A member has at most 50 folders, and no two folders whose names differ only in capital and small letters.

A post in a folder that cannot go back to the anoBox: the member no longer follows its site, or began to follow it again after the post was written. It is kept only in that folder and has no "Back to the anoBox". A line says so, unless the post can no longer be read: then only the line about that stands.

"Delete folder" asks once. The folder's posts go back to the anoBox, and the box says how many posts cannot go back and are gone with the folder. Every post stays on its site.

A post that its site deletes or a moderator takes down is gone from every anoBox and every folder. The site is not told what a member does with a post: a move, a delete or a like. Of a comment the site's own anoPod is told, once for a post until it has read that.

## The anoPod page and keepers

The anoPod page shows what a member's anoPod holds for them, as three icons with a name under each: "Keepers", "anoTools" and "anoShare". This part tells keepers, the next part anoTools, and the part after that anoShare. The keepers' page says what a keeper is: "A keeper is a photo or a video you want to keep for a long time. Keepers are stored free, forever." The Thai wallet writes the word keeper as it is, in its Thai sentences too.

- The menu entry "anoPod" stands right after "Wallet" [กระเป๋าเงิน], and Home has a tile of the same name. A business pod has neither.
- The icon "Keepers" opens the keepers' page, which has two buttons, "Upload keepers" [อัปโหลด keeper] and "Your keepers" [keeper ของคุณ].
- A keeper is a photo or a video of up to five minutes. For now a keeper cannot be deleted or put into an album, and its tags and a video's thumbnail cannot be changed after the upload. A member can share a keeper with other members: the part on anoShare tells how.
- Keepers are kept by the anoPod and not on the phone: they show wherever the member logs in, and after a recovery too.

### Uploading

- "Pick photos" [เลือกรูปถ่าย] opens the phone's own photo picker. The page names two limits, such as "You can save 4 photos at one time, and 40 in 24 hours." A pick of more photos than one upload takes, or than the member can still save, is not taken, and the page says so.
- Under "Tags" the member adds tags to the picked photos, for example the names of the people in them: with a tap on one of their own tags under "Your tags", each of which has a plus, or with a new one typed into "New tag" and "Add" [เพิ่ม]. The added tags stand in a row of their own under "Added to these photos" [แท็กที่เพิ่มในรูปถ่ายเหล่านี้], each with a cross, and a tap on one takes it off again. The tags go on every picked photo. A photo takes 10 tags at the most, each of 40 characters at the most, and can be saved with none.
- "Save N keepers" [บันทึก keeper N รูป] sends the photos two at a time, each as the picked file itself. A photo takes some seconds, and minutes on a slow connection; one whose upload takes more than about five minutes is not saved. The wallet has to stay open on the screen until all are saved. A saved photo shows small with a tick. A photo that could not be saved at that moment has a line with "Try again" [ลองอีกครั้ง]. A file that cannot be saved at all has a line that says why, and no such button: "This file is not a JPEG, PNG or WebP picture, so it cannot be saved. Pick another photo." for a HEIC photo and every other file of another kind, "This photo is too large to be saved. A photo can have 20 MB and 67 megapixels at the most." and "This file could not be read as a picture, so it cannot be saved. Pick another photo." At the end stand "See your keepers" [ดู keeper ของคุณ] and "Upload more" [อัปโหลดเพิ่ม], which brings the page back to its start.
- The wallet does not notice a photo that is a keeper already: saved a second time, it is a second keeper.
- A member who has saved as many keepers as 24 hours allow reads so, and in about how long more can be saved, such as "You can save more in about 3 hours." Until then the page has no "Pick photos". A keeper counts for the 24 hours after it was saved.
- What is kept is the picture and not the photo's own file: the file travels to the masterPod as it is, a server there draws it anew as a JPEG, and a photo whose longer side has more than 4,096 pixels is made smaller to that. With it are kept the day and the time it was taken and, when the photo's file names one, the place. Nothing else of the file is kept, and the file itself is not kept either. A photo whose file names no day is kept under the day of its upload. An iPhone hands the place over unless the member switches it off under Options in the photo picker. An Android phone hands over no place.

### Uploading a video

- Beside "Pick photos" stands "Pick a video" [เลือกวิดีโอ], for one video of up to five minutes. A longer one is not taken: "This video is longer than 5 minutes, so it cannot be saved. Pick another video." Tags are added as for photos, and "Save 1 keeper" [บันทึก keeper 1 รายการ] starts the upload.
- Under the picked video stands "Thumbnail" [ภาพปก]: the one picture that stands for the video among the keepers, and by which a search finds it. The page shows the picture from the video's first second. To choose another one, the member drags the slider under it, before the upload, to a moment that shows what they would search for later. A phone whose browser cannot show the video's pictures has no such part, and the picture then comes from the first second.
- A phone's video file is large, so the upload takes minutes. The page shows how far it is, such as "Uploading your video: 42 percent, about 4 minutes left. Keep the wallet open and in front." When the connection is lost, the upload waits and then goes on by itself. On an iPhone the file is smaller when the member taps Options in the photo picker and picks Current under Format.
- Then the page says "Your video is uploaded. We are converting it now, and it will appear among your keepers when that is done. You can close the wallet." A notification says when the video is among the keepers, and another when it could not be saved; a tap on that one shows why.
- A member can save 3 videos in 24 hours, beside the photos.
- The video is kept smaller than the phone filmed it, at 720 pixels on its shorter side, and the phone's file is not kept. The day it was filmed is kept, and no place.

### Your keepers and one keeper

- "Your keepers" shows the keepers as small pictures, the newest first by the day each photo was taken, and says how many there are. More of them load as the member scrolls down. A small picture that could not be loaded is a grey square.
- A tap on a small picture opens that keeper on a page of its own: the photo at 720 pixels, its day, its tags, "Download" [ดาวน์โหลด] and "Share" [แชร์], which the part on anoShare tells. "Back to your keepers" [กลับไปที่ keeper ของคุณ] leads back. When the page cannot load a photo, it says "This photo could not be loaded."
- A video keeper shows its thumbnail with a play mark and its length, such as 3:00. On its page the play button starts the video, with the phone's own controls. A video has no "Download". One that stood paused for some minutes shows its picture again, and the next tap plays on from there.
- "Download" fetches the picture as it is kept, in its full size. The file has the day and the time in its name and holds no place. On an iPhone or an iPad the button opens the share sheet, whose Save Image puts the photo into Photos. When the photo takes more than a few seconds to arrive, no sheet opens, and the page says "The photo is ready. Tap Download again." A second tap on the button opens the sheet at once. Elsewhere the photo is saved as a file.

### Searching

- In the box over the small pictures the member describes the photo they are looking for in their own words, in Thai or in English, and taps "Search" [ค้นหา]. The answer takes a few seconds and shows ten keepers: the ones that fit the words best stand first, and the keepers after them are the next closest ones, which may not fit. While keepers are left, "Show more" [แสดงเพิ่มเติม] stands under the answer and brings the next ten. "Show all keepers" [แสดง keeper ทั้งหมด] ends the search.
- A search that names a time, such as last year, shows keepers of that time only, by the day each is kept under: a photo that is kept under the day of its upload is not found under the time it was taken. When the sentence names nothing but a time, the answer is all keepers of that time, the newest first, 35 at a time. A place is found through a tag or through what the picture shows: nothing reads where a photo was taken. A person's name is found through a tag alone: the search does not know who is in a photo.
- An AI service outside turns the sentence into English search words first. When it does not answer, the sentence is searched as it was typed: the search then finds less, and does not go by a time that the sentence names.
- "No keeper fits these words." says that the search has no keeper to show, for example because no keeper is from the time that the sentence names. "The search is not answering right now. Try again in a few minutes." says that the search could not be made at that moment.

- A video is found by its tags and by what its thumbnail shows.

### Who can open a keeper

The photo travels to the masterPod, which has a program on the anoSphere's own servers look at it and write a few words about it, for the search, and then encrypts the photo to the anoPod's own key. From then on the member's wallet opens it, and the masterPod cannot. The encrypted photo is kept at two storage companies outside, which cannot open it either. A keeper that the member shares can also be opened by the people it is shared with, and the masterPod looks at it once when it is first shared, for the picture check: the part on anoShare tells both.

A video keeper is encrypted in the same way, after a server of the anoSphere's own has made it smaller. One thing differs: to play a video, the member's wallet hands the masterPod the key of that one video, so the masterPod can open that video while the member watches it and for a few minutes after. It cannot open the member's other keepers with that key.

What the masterPod keeps and can read of a keeper: the member's tags, the day and the time, the place, and the program's words and numbers for the search. No page of the wallet shows the place or the program's words. A search's sentence goes with the member's tags and the phone's date to an AI service outside, which turns the sentence into English search words and says which of the tags it means. No photo goes there, and the masterPod does not keep the sentence.

## anoTools

An anoTool is a small app of a member's own that lives in their anoPod. The anoTools screen says it so: "An anoTool is a small app of your own that lives in your anoPod. You tell Joy what you need, and she makes it for you." A tool is one page with boxes, lists and buttons. Its words, its language and its look are its own, as its member asked for them, so this file cannot name a tool's buttons. What a tool can do and what it cannot is told in the file anotools. An anoTool is for its member alone. An anoCloudTool is one that a member uses together with people whom they invite; a part further down tells of it. The Thai wallet writes the words anoTool and anoCloudTool as they are.

- The anoPod page shows three icons, "Keepers", "anoTools" and "anoShare". A business pod has no anoPod page and no anoTools.
- "anoTools" opens the anoTools screen: the member's tools, each as an icon on a coloured square with its title under it, in the order in which they were made, and after them a round plus sign for a new one and the icon "anoStore", of which a part further down tells. The plus sign asks "Who is this anoTool for?" "Only me" [ฉันคนเดียว] makes an anoTool, "Me and people I invite" [ฉันและคนที่ฉันเชิญ] an anoCloudTool, and then the tool maker opens. A member who has no tool reads "You have no anoTools yet."
- A tap on a tool opens it on the whole screen, as an app of the phone opens: the wallet's top bar and its menu are away while the tool is open. In the top right corner stands a small dark pill with three dots and an X. The X closes the tool, and so does the phone's own step back. The three dots open a menu with two entries, "Change this anoTool" [แก้ไข anoTool นี้] and "Delete this anoTool" [ลบ anoTool นี้].
- Tools are kept by the anoPod and not on the phone: they show wherever the member logs in, with everything that they saved.
- A member cannot read or change a tool's own text, copy a tool, give one to another member or take one out of the wallet as a file. And which of the two types a tool is never changes: a member who wants to use an anoTool of theirs with somebody else has Joy make a new anoCloudTool, which starts empty.

### The tool maker

The tool maker is the page on which Joy makes a tool for a member, or changes one that they have. It has the title "Tool maker" [สร้าง anoTool], an arrow that leads back, and two tabs, "Chat" [แชท] and "Try it" [ลองใช้]. One line under the tabs says: "Joy makes your anoTool from what you write here. What you write leaves your wallet to be answered, as a message to Joy does. Nothing that an anoTool saved goes with it."

- It opens by the round plus sign of the anoTools screen, for a new tool, and by "Change this anoTool" in a tool's menu, for a change of that tool. In the chat with Joy no tool can be made or changed.
- On "Chat" the member writes what they need, in their own words, and Joy answers. She makes the tool from what the member said, and asks first only when she cannot tell what the tool is for. Her answer says what she picked, such as how long the tool keeps what it saves. A member who wants it otherwise writes one more message.
- While she makes the tool the chat reads "Joy is making your anoTool…" That takes a few minutes, and the member does not have to wait on this page: Joy goes on when they open another page or another app, or close the wallet. Back in the tool maker they find that she is still at work, or her answer, with the tool behind "Try it". An answer that came while the member was away is also told by a notification, which leads to the tool maker: "Joy has answered you in the tool maker."
- While Joy answers, the round Send button is a round Stop button. A tap stops her within a few seconds. A tool that she had made by then stays, and waits behind "Try it".
- A message there cannot carry a picture, and there Joy does not search the web, make a picture or change the memory file.
- Under an answer that made or changed the tool stands the button "Try it". Like the tab of that name it opens the tool on the whole screen, working, and the X in the corner leads back to the chat. What the member saves while trying it is saved for real, and a photo or a question to an AI model counts toward the tool's limits as it does in a kept tool. A tool can come out wrong: the member finds that out here, and tells Joy what to change.
- The tool is not the member's yet. The wallet says until when it waits, when the tool opens the first time and always at the top of the menu behind the three dots, such as "This anoTool is not kept yet. It waits here until Dec 11, 19:52." That moment is 24 hours after Joy last made or changed it; trying it does not move the moment. Then it is deleted, with what was saved while trying it, and nothing else warns before. An anoPod has one such tool at a time.
- The white button "Keep" [เก็บ] in the pill makes it the member's, and so does "Keep this anoTool" [เก็บ anoTool นี้] in the menu: the anoTools screen opens with the tool on it, and what was saved while trying it stays in it. "Throw away" [ทิ้ง], in the menu, deletes it after a box that asks. It cannot be brought back.
- A member who left the page finds the waiting tool again, and the chat about it: a new tool behind the plus sign, and a change of a kept tool behind "Change this anoTool" in that tool's menu. The chat is kept encrypted in the browser of the device at hand, as the chat with Joy is: on another device the member finds the tool and not the chat. The chat is emptied when the tool is kept or thrown away, when the member opens the tool maker for another thing, and when the waiting tool is gone because its 24 hours have passed.
- When a tool waits there and the member opens the tool maker for another thing, a box asks first. "Throw away" deletes the waiting tool, and "Cancel" [ยกเลิก] opens the tool maker with it. When Joy is still at work there on another tool, the box asks whether to stop her: "Stop Joy" [หยุด Joy] stops her, and "Cancel" opens the tool maker with what she is at work on.
- A tool that makes documents cannot be made or changed while the anoSphere's server that checks a document's look cannot be reached. Every other tool can.
- When the wallet ended while the try-out stood open on the screen, as after a tool that made the wallet stand still, "Try it" shows this in the try-out's place the next time, on that device: "This anoTool's script stopped the wallet the last time. You can try the anoTool without its script, and tell Joy what to change." Under it is the button "Open without its script" [เปิดโดยไม่ใช้สคริปต์]. Once Joy has changed the tool, the try-out works as usual again.
- When the tool maker is switched off, a message is answered "The tool maker is switched off right now. Try again later."

### Changing a tool

- "Change this anoTool" opens the tool maker on that tool, and the member tells Joy what to change. The changed tool opens by "Try it", and the kept one stays as it is until the member decides. The try-out of a change starts empty and shows nothing that the tool saved; a sentence over it says so until it is closed.
- "Keep" [ใช้], or "Keep this change" [ใช้การแก้ไขนี้] in the menu, asks in a box first. The box says that the tool takes its new form and that everything that it saved stays. When the change took a box out of the tool, or made it another kind of box, the box names it and says that what the entries hold in it is no longer shown; those values come back if a later change brings the box back. When the change makes the tool keep things for another length of time, the box says so: a tool that goes from no end to one year deletes what it holds on that day one year later, not at once. And what was saved while trying the change is not kept.
- After "Keep this change" there is no way back to the tool as it was: the member asks Joy to change it again. "Throw away" drops the change, and the tool stays as it is.
- What a member had typed into the tool's boxes without saving is gone after a kept change.

### A tool's page

Everything on a tool's page is the tool's own but a few pieces of the wallet's, which are the same in every tool and stand in the wallet's language.

- What the wallet says of a press comes out of the pill in the corner. While a press is under way a small ring turns there. Then it says what was done, such as "Saved.", for a few seconds. What went wrong stands in a dark box under the pill until the next press, or until it is tapped away. When something did not work at that moment it says "This did not work right now. Try again in a few minutes."
- There it can also say "This anoTool is asking too fast. It goes on in a moment." The tool then goes on by itself within a minute. And right after a tool opened it can say "This anoTool's script has a fault, so a part of it may not work. You can have Joy change it." The tool works but for a part of it, and the member can tell Joy in the tool maker what does not work.
- A tool can make the whole wallet stand still on a phone, so that nothing on the screen reacts to a tap. The member then closes the wallet and opens it again. The next time that tool is opened on that device, this stands in the place of its page: "This anoTool's script stopped the wallet the last time. You can open the anoTool without its script, have Joy change it, or delete it." Under it are three buttons. "Open without its script" shows the tool, and the wallet says "This anoTool is open without its script, so some of its parts may not work." Everything that it saved is there, and some of its buttons may do nothing. "Change this anoTool" opens the tool maker, where the member tells Joy what happened; once that change is kept, the tool opens as usual again. "Delete this anoTool" deletes the tool, after the box that asks. While the tool opens this way, its menu has a third entry, "Run its script again" [ใช้สคริปต์อีกครั้ง], which opens it as usual once more: it is for a wallet that ended for another reason while the tool was open, such as a phone that ran out of power. On another device the tool opens as usual.
- A list shows 30 entries at a time, and "Show more" [แสดงเพิ่มเติม] under it brings the next ones.
- Before entries are deleted a box asks, with the red button "Delete" [ลบ]. Deleted entries cannot be brought back.
- A photo. A tool's form can hold a photo box, which opens the phone's own photo picker; the photo is saved with the entry. What is kept is the picture and not the photo's own file, as with a keeper: a small picture and one of 720 pixels, and the full photo only in a tool that was made to keep full photos. A file that is no JPEG, PNG or WebP, such as a HEIC photo, is not saved, and the wallet says so. A list shows the small picture, and a tap on it opens a box with the photo at 720 pixels and "Close" [ปิด].
- A tool can have a button that makes a saved photo a keeper. A box asks first, with the button "Make it a keeper" [ทำเป็น keeper]. In a tool that keeps no full photos it says that the keeper will be a picture of 720 pixels. The photo then stands among the member's keepers too, and counts as one of the keepers of 24 hours.
- A tool can search its photos by a sentence that the member types, as the keepers' search does: ten photos at a time, the ones that fit best first. When the search has no photo to show, the wallet says "No photo fits these words."
- A button can ask an AI model about the text in a form's boxes, with one photo at the most. The answer is written into the tool's page while it arrives, or fills boxes of the form, and then the wallet says "Filled in. Please check it." Nothing is saved by it. While the model searches the web it says "Searching the web…"
- A document. A tool can make documents from what the member typed and from ticked entries, in a look that the tool holds, which is called a layout. A document opens in a box over the whole screen with three buttons, "Download" [ดาวน์โหลด], "Delete" and "Close". "Download" hands the document over as a Word file. On an iPhone or an iPad it opens the share sheet; when the file takes more than a few seconds, no sheet opens, the box says "The Word file is ready. Tap Download again." and a second tap opens the sheet at once. A deleted document cannot be brought back; its entries and their photos stay.
- A tool can have a button that has a new layout made from the member's description, after which the wallet says "Layout made.", and a button that saves a picture of the tool's own, such as a logo.
- What a member typed into a tool's boxes and has not saved yet, and which entries are ticked, is kept: it is there again after the wallet was closed, and on another device.
- "Delete this anoTool", in the menu, asks in a box with the red button "Delete" and deletes the tool with everything that it saved, its photos and its documents too. It cannot be brought back.
- A tool keeps what it saves for one year or with no end. Joy picks one of the two when she makes the tool and says which in her answer, and a kept change can move it. In a tool that keeps one year, each entry is deleted one year after it was saved, and a document too; the box of such a document names the day. 30 days before the oldest entries go, a notification says so and leads to the tool: "The oldest entries of one of your anoTools will be deleted in 30 days. After that, each entry is deleted one year after it was saved." It stands under "All" [ทั้งหมด] alone.

### anoCloudTools

An anoCloudTool is a tool that several members use together, with the same entries, photos and documents. The member who had it made is its owner. What this part does not say is as in every anoTool.

- The owner invites the others once the tool is kept: they open "People" [ผู้ใช้ร่วม] in the tool's menu, type a part of the person's name or username, tap the person in the list that appears, and then "Invite" [เชิญ]. A business pod is not in that list. The person gets a notification, and the invitation stands on their anoTools screen under "Invitations", with "Accept" [ยอมรับ] and "Decline" [ปฏิเสธ]. Before they accept, a box says that the owner can read everything that is saved in the tool and can change or delete it, and that others in it may read it too. The owner gets a notification of the answer.
- Only a vouched personal anoPod whose setup is complete can be invited. A tool has 50 places: the owner takes one, and an invitation that is not answered yet takes one too.
- The page "People" shows everybody in the tool. There the owner takes an invitation back with "Withdraw" [ถอนคำเชิญ], and takes a person out with "Remove" [นำออก]. Everybody else leaves the tool with "Leave this anoCloudTool" [เลิกใช้ anoCloudTool นี้], in its menu. Whoever left or was removed cannot open the tool any more, also when they have it open, and what they saved stays in it. For coming back they need a new invitation.
- On the anoTools screen an anoCloudTool has a small mark of two people, and one of somebody else's shows the owner's name. The menu of the open tool says at its top whose it is, how many people are in it, and "Others can read what you save here."
- What somebody saves, changes or deletes shows by itself, within a few seconds, to everybody who has the tool open. Nobody gets a notification of it.
- What each person sees and may do is the owner's to settle with Joy, when she makes the tool or changes it. A box or a button can be the owner's alone, and a tool can show each person only what they saved themself. When the owner says nothing about it, everybody sees everything, and each person can change and delete what they saved, and the owner everything. There is nothing between the owner and the others: no helper who may do more than the rest.
- When somebody presses a button that changes an entry, and somebody else has changed that entry meanwhile, nothing is written and the wallet says "Somebody changed this entry before you. You see it with that change now. Press the button again to make yours." When that entry was deleted, or does not fit the list any more, it says that it is not in the list any more.
- Only the owner can have the tool changed, and delete it. Before "Keep this change" the box also tells the owner what everybody will see from then on that they could not see before. After a change whoever has the tool open reads "mai has changed this anoCloudTool.", and "Open it again" [เปิดอีกครั้ง] opens the new form. What somebody had typed and not saved stays in the boxes that the tool still has. A delete is for everybody in the tool, and each of them gets a notification. The owner cannot leave the tool or hand it to somebody else.
- A tool with a script, or with a button that sends texts or photos to an AI company, says so to each person before they accept. When a change brings the first one, the tool's page says so to everybody but the owner before it opens, with two buttons, "Open" [เปิด] and "Leave this anoCloudTool".
- A photo that somebody saves in an anoCloudTool goes through a picture check before anybody sees it. When the check stops it, the wallet says so, for some kinds also why, and nothing is saved.
- A document can be deleted by the person who made it and by the owner. For anybody else its box has no "Delete".
- The space in a tool is for all people in it together. A photo and a question to an AI model count toward the limits of the person who presses the button.

### The anoStore

The anoStore is where a member finds tools that approved makers made, and adds one. Joy does not make such a tool and cannot change it. The Thai wallet writes the word anoStore as it is.

- The icon "anoStore" on the anoTools screen opens the page of that name: "Tools made for the anoSphere. Add one, and it is yours." It lists the tools, the newest first, each with its picture, its title and one sentence. A tap on a tool opens its page: what its maker wrote about it, such as whether it connects to the internet, and "Add" [เพิ่ม]. Every tool is free.
- "Add" puts the tool among the member's anoTools, with its own picture as its icon. It counts as one of the anoPod's 200 tools. Where the maker made the tool for several people too, "Add" first asks "Who is this anoTool for?", as the plus sign does, and with "Me and people I invite" the added tool is an anoCloudTool: its owner invites people as in every anoCloudTool, and all of them work with what the tool saved. The answer stays for good. A member can add a tool again, with either answer: each added tool starts empty and saves for itself.
- An added tool opens and closes like every tool, and saves by itself. A member cannot change it, so its menu has no "Change this anoTool". Its maker can update it: the member then has the updated tool the next time they open it, with what it saved before, and nothing tells them of the update. It has "Earlier saves" [การบันทึกก่อนหน้า] and "Delete this anoTool"; in an anoCloudTool the owner has both, and everybody else "Leave this anoCloudTool".
- "Earlier saves" opens a page that says "The wallet keeps the last 10 saves of this anoTool. A save is made when the anoTool has not been used for an hour." It lists the saves by day and time. A tap on one, and "Restore" [กู้คืน] in the box, makes the tool as it was then; how it was before is kept as a save too. In an anoCloudTool that is for everybody in it.
- An added tool holds 10 MB for each person in it. A full one says "This anoTool holds 10 MB, and that is the most it can hold." It then takes only what makes it no larger, and a delete.
- Deleting an added tool deletes all that it saved, its earlier saves too. The tool stays in the anoStore.
- A tool of the anoStore is its maker's program. It can connect to the internet and send there what a member puts into it, and no picture in it is checked. What it saved is readable at the masterPod while the tool is in use and for a short time after; then it is encrypted, and only the wallet of its member, or of the people in it, can have it opened again.

### The limits

- An anoPod keeps 4 new tools in 24 hours and holds 200 tools in all. At the first the tool maker says "You have kept 4 anoTools in the last 24 hours." and in about how long the next one can be made, such as "You can make the next one in about 3 hours." Its message box is off, and comes on when the member opens the tool maker again after that time. A tool that waits in the tool maker can still be changed there, and kept once a place is free. At the second it says "Your anoPod holds 200 anoTools, and that is the most it can hold. Delete an anoTool that you no longer use." A change of a kept tool counts toward neither.
- A tool holds 100 MB of entries, 1,000 documents, 20 layouts and 5 pictures of its own. 100 MB is about 100,000 ordinary entries, each with a few words, a number and a day, and fewer when they hold long texts; the photos themselves do not count toward it. A tool that is full says "This anoTool holds 100 MB, and that is the most it can hold. Delete entries that you no longer need." One press of a button works on 100 ticked entries at the most, and a document takes 100.
- An anoPod's tools together save 100 photos in 24 hours. Past that the wallet says so, and when it works again.
- Two temporary limits hold how much an anoPod can have the AI models do. Neither is a number of messages: a long task uses more of a limit than a short one, and what a member does not use on one day stays for the next days, up to a most. A message in the tool maker counts toward the limit for making tools, also one that Joy answers with a question. At that limit the tool maker says "We currently have temporary limits as safeguards as we grow and learn. You have hit the limit for making tools today. It resets at 07:00. You can still chat with Joy and use your tools." Everything counts toward the limit for Joy and the AI models: the tool maker's messages, every message to Joy with her web searches and her pictures, every question that a tool asks an AI model, a new layout, and a sentence to Joy in anoCut. At that limit the chat with Joy, the tool maker, the line under a tool's button and anoCut say "We currently have temporary limits as safeguards as we grow and learn. You have hit the limit for Joy and the AI models today. It resets at 07:00." The time is by the member's own clock.

### Who can read what a tool holds

- A tool itself, its page, its buttons with what they tell an AI model, and its layouts, is readable at the masterPod, as the tool waits in the tool maker and after it is kept.
- What a tool saves travels to the masterPod, which encrypts it there: everything but photos with a key that the member's wallet works out for that one tool and sends with each press of a button that reads or writes what the tool saved. The masterPod keeps no such key, so it can read what a tool saved only while the tool is in use and for a short time after. A photo, and a picture of the tool's own, is encrypted to the anoPod's own key, as a keeper is, after which the masterPod cannot open it. What a member typed and has not saved is encrypted in the wallet, with a key that the masterPod is never given.
- In an anoCloudTool everybody can read what the tool shows them, and the owner everything. Its photos are encrypted to a key of the tool's own, which only the wallets of the people in it have. What a person typed and has not saved is for that person alone, but for a tool with a script: a script can read it, also when it is never saved.
- What a member writes in the tool maker leaves the anoSphere's servers: it goes to an AI company outside, with the member's memory file, to be answered, as a message to Joy does. With it go the tool as it is written and how many entries and documents it holds. Nothing that a tool saved goes there: no entry, no photo, no document and no typed word.
- A button that asks an AI model sends the text of its form's boxes and its one photo to an AI company outside. Nothing else that the tool saved goes with it, unless the tool was made to put it into the question. A button that has a layout made sends the member's description and the names of the tool's boxes and lists.

## anoShare and anoCircles

With anoShare a member shares keepers, photos and videos, with other members. An anoCircle is a list of people that belongs to one member, and the page says it so: "An anoCircle is a list of people you share keepers with. Only you see its name and who is in it." The people in an anoCircle see what its owner shared with it, like it, comment on it and download a shared photo. The Thai wallet writes anoShare and anoCircle as they are.

- The icon "anoShare" on the anoPod page opens the anoShare page, which has two parts, "Shared with you" [แชร์กับคุณ] and "Your anoCircles" [anoCircle ของคุณ]. A business pod has no anoShare.
- Every member has four anoCircles from the start: "Family" [ครอบครัว], "Friends" [เพื่อน], "Business" [ธุรกิจ] and "Acquaintances" [คนรู้จัก]. They are made when the member first opens the page, with their names in the language that the wallet has at that moment. The member renames them, deletes them and makes more with "New anoCircle" [anoCircle ใหม่], 20 in all at the most. A name has 40 characters at the most.
- Only a member with a personal anoPod whose setup is complete can be in an anoCircle, and nobody outside the anoSphere. One anoCircle takes 5,000 people, an invitation that is not answered yet counted.

### Putting people into an anoCircle

- A tap on an anoCircle opens its page. It lists the people in it in the order of their usernames, 30 at a time, with "Show more" [แสดงเพิ่มเติม] under them. "Add someone" [เพิ่มคน] opens a search by name or username: the member taps the person in the list and then "Invite" [เชิญ].
- A person who is in none of the member's anoCircles is asked once. They get a notification, and the invitation stands on their own anoShare page with "Accept" [ยอมรับ] and "Decline" [ปฏิเสธ]. Until they answer they stand under "Invited, not answered yet", with "Withdraw" [ถอนคำเชิญ]. The member gets a notification of the yes and of the no.
- A person who is in another anoCircle of the member's has said yes before. They are in the new one at once, are not asked again and get no notification. So a member can put a person into a second anoCircle. To move a person to another anoCircle, the member puts them into the new one first and removes them from the old one after that.
- "Remove" [นำออก] beside a person takes them out of that anoCircle, after a box that says what it means. They get no message, and what they downloaded stays with them. Their comments stay under the member's keepers until the member deletes them. A person who is then in none of the member's anoCircles needs a new invitation.
- The menu at the top of an anoCircle's page has "Rename" [เปลี่ยนชื่อ] and "Delete this anoCircle" [ลบ anoCircle นี้]. Deleting an anoCircle also deletes the likes and the comments on what was shared with it. The keepers stay.
- The people in an anoCircle are not shown its name or who else is in it. They see the name and the picture of whoever comments.

### Sharing a keeper

- The page of a keeper has the button "Share" [แชร์]. It opens a box with the member's anoCircles, a checkbox beside each, and "Save" [บันทึก]. A tick shares the keeper with that anoCircle, and taking a tick off stops sharing it there. Keepers are shared one at a time.
- A photo that is shared for the first time goes through the picture check, the same check as the pictures of a post. The page says "Checking the photo…" and then, for example, "Shared with Family." A photo that the check stops is not shared, and the page says why for three of the four rules, such as "The picture check stopped this photo: it seems to show nudity or sex. It was not shared." When the check cannot be made at that moment, the page says "This photo could not be shared right now. Try again in a few minutes."
- A video is checked by pictures from inside it, which takes longer: "We are checking your video now. It will be shared when that is done. You can close the wallet." A notification says when the video is shared, or that the check stopped it.
- Under the keeper then stands "Shared with:" with the anoCircles that it is shared with. A tap on one opens the keeper as that anoCircle sees it, with its likes and its comments. A keeper that is shared with two anoCircles has likes and comments in each of them, apart.
- A person who is put into an anoCircle later sees what was shared with it before.
- A shared keeper has no text of its own: what the member wants to say about it is written as its first comment. The people see the picture or the video, the day it was shared, the likes and the comments, and nothing else of the keeper: not its tags, its day or its place.

### What is shared with a member

- Under "Shared with you" stands each member who shares with this one, with the number of keepers. A tap shows them as small pictures, the one that was shared last first. A tap on a small picture opens that keeper: the photo or the video, who shares it and since which day, the thumb for a like with the number of likes, the comments, and for a photo "Download" [ดาวน์โหลด], which fetches it in its full size. A shared video has no download.
- A comment is a text of up to 1,000 characters, or a sticker. It cannot be changed, only deleted, by its writer and by the keeper's owner. Under the box stands who can read it, such as "Only Noi and people Noi shares this keeper with can read your comment. They see your name and your picture." Nobody is shown who likes a keeper.
- A newly shared keeper, a like and a comment show by themselves within a few seconds. A member gets one notification when somebody shares new keepers with them, and the owner gets one when a shared keeper has new comments. No second one comes while the first is not read.
- A keeper that its owner shared with two anoCircles which this member is in stands twice in the list.
- The menu of a member's line has an entry such as "Stop seeing Noi's keepers", with that member's username in it. After its box the member sees nothing of that member's keepers any more. That member is not told, and a new invitation is needed to see them again. The likes and the comments that this member wrote under those keepers stay, and this member can no longer delete them, so a member who does not want a comment to stay deletes it first.
- A member cannot share another member's keeper on to others, and cannot add a keeper to another member's anoCircle. Nobody can report a shared keeper to the moderators.

### Who can open a shared keeper

A shared keeper is not copied: it stays the member's own keeper. The member's wallet hands the people in the anoCircle the keys of that one keeper, encrypted so that only their wallets can read them. With these keys their wallets open that keeper and nothing else of the member's. The masterPod cannot read the keys.

For the picture check, the member's wallet hands the masterPod the key of one size of the photo, when the photo is shared for the first time. The masterPod opens that picture once, a program on the anoSphere's own servers judges it, and neither the key nor the picture is kept. For a video the masterPod also opens the video once, and a server of the anoSphere's own takes six pictures from it, which are judged the same way.

The masterPod can read which member shares which keeper with which anoCircle, who is in an anoCircle, who likes a shared keeper, and who wrote a comment and when. It cannot read an anoCircle's name or the text of a comment. Taking a person out of an anoCircle does not take back a photo that they downloaded.

## Anos accounts

An anos account holds anos on the ledger. A member opens accounts on the Wallet page and can have several. An account has a type, and the type sets how anos leave it. The type never changes, and an account stays on the ledger for good: the wallet has nothing that closes or deletes one.

The four types:

- "Spending account" [บัญชีใช้จ่าย]: a transfer waits for nothing and is written as soon as the validators have approved it. Only a spending account can put anos in escrow, can stake, can pay a business pod's license and can pay on a business's site.
- "Guarded account" [บัญชีหน่วงเวลา]: every transfer waits 7 days before it is written, and the member can cancel it while it waits.
- "Vault account" [บัญชีนิรภัย]: the same, with a wait of 30 days.
- "Assisted account" [บัญชีมีผู้ยืนยัน]: every transfer waits until two attestors have checked that it is really the member who sends it.

Every type receives anos the same way, with nothing to do: anos sent to the account's id arrive in it. When a member has two accounts of one type, the wallet numbers them, oldest first: Spending account 1, Spending account 2.

One rule holds for every account: it can have one transaction waiting at a time. While a transfer is pending, an escrow trade is open with the account as the seller, an assisted transfer waits, or a transfer waits out its lock, the account can send nothing else, and its send button is off. The anos that wait still count in the account's balance until they are written. What is free shows as available.

### The Wallet page

Menu entry "Wallet" [กระเป๋าเงิน]. From top to bottom:

- The balance card. It is on this page alone, and right after a login it can say "Reading…" for a moment. "Total" is what all accounts hold plus what is staked. Under it stand "Available" [ใช้ได้], "Staked" [วางหลักประกันไว้], "In escrow" [อยู่ในเอสโครว์] and, only when above zero, "Being sent" [กำลังส่ง] (assisted transfers, transfers that wait out a lock, and pending transfers). A row above zero can be tapped. It opens a list of what the amount is made of, and a tap on a line opens its page: the account, the escrow trade or the assisted transfer. A staked line opens nothing.
- The button "Noted transactions" [ธุรกรรมที่บันทึกไว้].
- One card for each account, with its name and balance. A tap opens the account's page. While anos wait, a small line says how many are available and how many wait, and in what.
- "Open a new account": a box for the type, the button "Create anos account" [สร้างบัญชี anos] and "Refresh" [รีเฟรช].

Opening an account: "Create anos account" opens a box that names the type and says "The account is added to the ledger and stays there for good." Its button asks for the passkey. Then six steps run by themselves, and the new card reads "Waiting for the ledger…" until the account is on the ledger. There is a limit on new accounts for one anoPod. Past it the page says so and asks to try again later.

What a card can say in place of a balance:

- "Waiting for the ledger…": the account was sent and is not written yet. The page looks again every 5 seconds.
- "Not submitted to the validator", with the button "Resubmit" [ส่งอีกครั้ง]: the creation did not reach the validators, and the button sends it again.
- "Lost with the old passkey": see the part on recovery.

When opening fails before the account is registered, the button reads "Retry" [ลองอีกครั้ง], which starts over.

### The page of one account

A tap on an account's card opens its page: the account's id with a copy button, the balance, "Refresh", the send form, and under their headings what waits: "Pending" [รอดำเนินการ], "Escrow trades" [การซื้อขายแบบเอสโครว์], on an assisted account "Assisted transfer" [การโอนแบบมีผู้ยืนยัน], on a guarded or vault account "Locked transfer" [การโอนที่ถูกล็อก]. At the bottom is the button "Transaction history" [ประวัติธุรกรรม].

## Sending anos

A member sends from the page of the account that holds the anos. The form has:

- "Recipient account id" [รหัสบัญชีผู้รับ]: the other account's id, typed, or pasted with the paste button in the box.
- "Amount (anos)" [จำนวน (anos)].
- On a spending account a box "Kind" [ชนิด]: "plain" [ธรรมดา] for an ordinary transfer, "escrow" [เอสโครว์] for an escrow trade, "stake" [วางหลักประกัน] for a stake. A stake has no recipient. It has the box "Stake for" [วางหลักประกันเพื่อ] instead.
- The send button. It reads "Send" [ส่ง] followed by a word of the code for the kind of transfer: anosTransfer, escrowTransfer or transferToFund on a spending account, guardedAnosTransfer, vaultAnosTransfer or assistedAnosTransfer on the other types. It stays off until the recipient is a whole account id and the amount is a number above zero.

The button opens a box, "Send N anos?", with the kind, the account the anos leave and the recipient's whole id. "Cancel" [ยกเลิก] sends nothing. "Send" asks for the passkey and then sends. The form empties at once, so the same send cannot go out twice. Under the form then stands a line that begins with the word accepted and gives the transaction's id, or the refusal in red.

A plain transfer from a spending account waits for nothing. It shows under "Pending" [รอดำเนินการ] until the validators have written it. It cannot be cancelled and cannot be taken back. Anos sent to a wrong id are with whoever holds that account. The wallet does not check who owns a recipient id.

### Guarded and vault accounts: the lock

A transfer out of a guarded account is dated 7 days and 10 minutes ahead, one out of a vault account 30 days and 10 minutes. Until then it waits on the validators.

- It shows on the account's page under "Locked transfer" [การโอนที่ถูกล็อก], with the amount and the recipient.
- Its stages: "Waiting for the validators" [กำลังรอผู้ตรวจสอบ]; "Waiting out the lock" [กำลังรอตัวล็อกเวลา], with the moment the lock ends; "Unlocked, being written" [ปลดล็อกแล้ว กำลังเขียน]; and "Being cancelled" [กำลังยกเลิก] after a cancel.
- The member can cancel it while the stage is "Waiting out the lock" or "Unlocked, being written": the red button "Cancel transfer" [ยกเลิกการโอน] then stands under the row. In the first stage there is no button yet. The box "Cancel this transfer?" has "Back" [ย้อนกลับ] and "Yes, cancel the transfer" [ใช่ ยกเลิกการโอน], which asks for the passkey. The anos then stay in the account. A cancel cannot be undone.
- A cancel in the first 10 minutes after the send is refused, and the page says to try again in a few minutes.
- Once the transfer is written it cannot be taken back.
- The send button stays off until the wallet has loaded the lock's numbers. The page says so then, and "Refresh" [รีเฟรช] tries again.

The wait is there so that a member can stop a transfer that is not theirs. Security alerts tell the member by email and on the phone when a transfer starts to wait. While none are set up, the account's page has the link "Set up security alerts" [ตั้งค่าการแจ้งเตือนความปลอดภัย].

### Assisted accounts: the assisted transfer

A transfer out of an assisted account is held until two attestors have checked it. It shows on the account's page under "Assisted transfer" [การโอนแบบมีผู้ยืนยัน] as a link to a page of that name, with the amount, the recipient, the stage and how many of the two attestations are in.

The stages, and what the member can do:

- "Waiting for the validators" [กำลังรอผู้ตรวจสอบ]: the validators are still accepting it. Nothing can be done yet.
- "Waiting for attestors" [กำลังรอผู้ยืนยัน]: an attestor opens a case. The member cannot open one. The case shows under Cases, and on this page with the button "Go to the case" [ไปที่เคส]. On the case page the member shares their lookup id, and the attestor meets the member on a video call. The member can cancel.
- "Attested, being written" [ยืนยันแล้ว กำลังเขียน]: both attestors have signed, and the transfer is written in the next round. The member can still cancel until then.
- "Being cancelled" [กำลังยกเลิก]: the member cancelled, and the anos stay in the account.

The red button "Cancel transfer" asks once, with "Yes, cancel the transfer" and "Back", and asks for the passkey. It cannot be undone. As with a locked transfer, a cancel in the first 10 minutes can be refused. When attestors dismiss the case, the page gives the reason, and the anos stay held until the member cancels or an attestor opens a new case.

## Escrow trades

An escrow trade is for two people who trade anos for something outside the wallet, such as money sent to a bank account. The seller of the anos goes first without giving the anos away: the anos are held on the ledger, and they go to the buyer only when the seller releases them, or when attestors decide so.

What a trade is made of:

- It is one transfer from the seller's spending account to the buyer's account, held by the validators. The held anos are still in the seller's account, and the wallet shows them as in escrow. While the trade is open, that account can send nothing else.
- The trade belongs to the two accounts, not to a chat. It is on the ledger from the moment the seller starts it until it is released or cancelled. Nothing that happens in a chat or to a listing changes it.
- The wallet never sees the buyer's payment. Only the seller knows whether the money has arrived.

### How a trade starts

Most trades start in a marketplace chat, from the trade box at the top of the chat (see the marketplace): the buyer sends an account id there, and the seller presses "Put the anos in escrow" [นำ anos เข้าเอสโครว์]. A trade can also be sent from a spending account's send form, with the kind "escrow" [เอสโครว์] and the buyer's account id as the recipient.

### The stages

A trade has one stage at a time.

- "Waiting for the validators" [กำลังรอผู้ตรวจสอบ]: the trade was sent and the validators are checking it. Neither side can do anything yet. The buyer must not pay yet.
- Held. For the seller the stage reads "Waiting for you to release the anos" [กำลังรอให้คุณปล่อย anos], for the buyer "Waiting for the seller to release the anos" [กำลังรอให้ผู้ขายปล่อย anos]. The anos are held for the buyer, and the seller cannot take them back alone. This is when the buyer pays. The three actions below are open in this stage and in no other.
- "Being released" [กำลังปล่อย]: the release is in. The anos reach the buyer at the next write.
- "Being cancelled" [กำลังยกเลิก]: the cancel is in. The anos stay with the seller.
- "In dispute, attestors are deciding" [อยู่ในข้อพิพาท ผู้ยืนยันกำลังตัดสิน]: one side disputed. From here neither side can release or cancel. Attestors decide.

After that the trade is closed: either released, and then it is in both accounts' transaction history, or cancelled, and then the anos never left the seller's account. The page of a trade that has ended says that it is closed, or that it is not open.

### Who can do what while the anos are held

- The seller can release, with the button "Release the anos" [ปล่อย anos]. The box asks "Release N anos to the buyer?" and says "Do this only when the money is in your own bank account. A picture of a payment slip is not proof." Its button is "Yes, release the anos" [ใช่ ปล่อย anos]. A release cannot be undone.
- The buyer can cancel, with the text button "I have not paid: cancel the trade" [ฉันยังไม่ได้จ่ายเงิน: ยกเลิกการซื้อขาย]. The wallet first asks "Have you sent any money to the seller?" with the answers "No, I have not paid" [ยัง ฉันยังไม่ได้จ่ายเงิน] and "Yes, I have paid" [ใช่ ฉันจ่ายเงินแล้ว]. After the no comes the box "Cancel this trade?" with "Yes, cancel the trade" [ใช่ ยกเลิกการซื้อขาย]. After the yes the wallet says not to cancel, because the seller would keep the anos and the money, and offers the dispute. A cancel cannot be undone. A cancel in the first 10 minutes after the trade was made is refused.
- Either side can dispute, with the red button "Something is wrong: dispute" [มีสิ่งผิดปกติ: โต้แย้ง]. The box "Dispute this trade?" says to use it when the other side does not answer or something is wrong. Its button is "Yes, dispute" [ใช่ โต้แย้ง]. A dispute cannot be undone.
- The seller cannot cancel, and the buyer cannot release. A seller who wants out asks the buyer to cancel, or disputes.

Each of the three asks for the passkey. In the boxes the first button is "Back" [ย้อนกลับ], which does nothing.

The wallet's two rules for this stage: a buyer does not pay until the status box says that the anos are in escrow, and a message in the chat is no proof of that. A seller releases only when the money is in their own bank account, and a picture of a payment slip is no proof of that.

### Where a trade shows

- The page "Escrow trade" [การซื้อขายแบบเอสโครว์] has every action. It is reached from the page of the seller's or the buyer's account, where the open trades are listed under "Escrow trades" [การซื้อขายแบบเอสโครว์]: each line is a link with the amount and the other account's id. A seller also reaches it from the row "In escrow" [อยู่ในเอสโครว์] of the balance card, which lists the trades the member sells in. Both sides reach it from the link in a chat's trade box.
- On that page: which side the member is on, a status box, the amount, the other side's account, when the trade was made, the stage, the transaction's id, and the buttons for the member's side while the anos are held. It refreshes every 5 seconds while the trade is open.
- The trade box in a marketplace chat shows the same status box. Of the three actions it has only the seller's release, as the button "I have been paid: release the anos" [ฉันได้รับเงินแล้ว: ปล่อย anos], and a link to the page above.

The status box says in a headline whether the anos are in escrow, which of the four steps of a trade it is at (see the marketplace), and the one thing to do. The headlines: "Not in escrow" [ไม่อยู่ในเอสโครว์], "Not in escrow yet" [ยังไม่อยู่ในเอสโครว์] while the validators check, "In escrow: N anos" [อยู่ในเอสโครว์: N anos], "Being released" [กำลังปล่อย], "Being cancelled" [กำลังยกเลิก], "In dispute" [อยู่ในข้อพิพาท], and in a chat's box "Released: N anos" [ปล่อยแล้ว: N anos] after the end.

### A dispute

After a dispute the trade's page says who disputed, and the verdicts so far. Attestors open a case, which shows under Cases and behind the button "See the case" [ดูเคส] on the trade's page. Each side uploads evidence on the case page. Two attestors who agree decide: either the anos are released to the buyer, or the trade is cancelled and the anos stay with the seller. When the first two disagree, a third decides. Attestors can also dismiss a case, with a reason. The trade then stays in dispute and the anos stay held. The wallet shows no time by which a dispute is decided.

## The marketplace

The marketplace is where a member who wants to buy or sell anos for another currency finds someone to trade with. A listing is an advert. It holds no anos and moves none: the trade itself is an escrow trade between two accounts.

### Listings

- The page "Marketplace" [ตลาด] shows the open listings as cards: the price for one anos, selling or buying, the quantity and the total, the owner and the country. The list can be narrowed by side, country, currency, quantity and price, and sorted.
- "New listing" [ประกาศใหม่] (a round plus button on a phone) opens the form: "I am selling anos" [ฉันขาย anos] or "I am buying anos" [ฉันซื้อ anos], the quantity, the price for one anos, a currency and a country, then "Create listing" [สร้างประกาศ]. An anoPod can have only so many open listings. Past that the form says so and asks to close one first.
- "Your listings" [ประกาศของคุณ], a row above the cards, lists the member's own listings, each with the people who connected and the button "Close" [ปิด].
- A listing cannot be edited. Its owner can close it: people can then no longer connect, and the chats stay. A closed listing cannot be opened again. The member makes a new one.

### From a listing to a chat

- On someone else's listing the button is "Connect" [ติดต่อ]. It opens a box for a first message, with ready-made words, and "Send" [ส่ง]. That makes a private chat about the listing between the two and invites the owner.
- Until the owner answers, the listing's page has a grey button that says it is waiting for the owner to accept. Once the owner accepts, it has "Open chat" [เปิดแชท].
- The owner sees the person on the listing's page, under "Your listings" and under Requests in Chat, with "Accept" [ยอมรับ] and "Decline" [ปฏิเสธ].
- When the owner declines, or later leaves the chat, the other person's page of the listing says that the owner did not accept and, while the listing is open, has "Connect again" [ติดต่ออีกครั้ง], which invites the owner into the same chat again.

### The trade box in a marketplace chat

The two traders, the person who pressed "Connect" and the listing's owner, see a box at the top of the chat, above the messages. Anyone else in the chat, such as an invited attestor, gets no box. The seller is the owner of a selling listing, or the other person of a buying listing.

The box says the trade from the member's side, the price and the total, then the status box of the escrow trade, then the one button that the next step needs:

1. The buyer presses "Send my account" [ส่งบัญชีของฉัน] and picks one of their accounts. The id goes into the chat. Afterwards the button reads "Send another account" [ส่งบัญชีอื่น].
2. The seller presses "Put the anos in escrow" [นำ anos เข้าเอสโครว์], which shows only once the buyer's account id is in the chat. A small form asks which spending account the anos leave, which of the buyer's accounts they go to, and the amount. "Start" [เริ่ม] opens a box that asks to confirm, and "Yes" [ใช่] asks for the passkey.
3. While the anos are held, the box tells the buyer to pay, and tells the seller to look in their own bank account. When fewer anos are held than the listing says, the buyer is told to pay only for those.
4. The seller presses "I have been paid: release the anos" [ฉันได้รับเงินแล้ว: ปล่อย anos].

While the anos are held the box also has the link "Something wrong?" [มีสิ่งผิดปกติหรือไม่]. It leads to the page of the escrow trade, where the dispute and the buyer's cancel are. In every other open stage the link reads "See the trade" [ดูการซื้อขาย]. "How a trade works" [การซื้อขายทำงานอย่างไร] opens the four steps and the rules.

The box reads the validators when the chat opens and every 5 seconds. After a release it says "This trade is finished. To trade again, start a new chat.", and the owner of an open listing gets the button "Close the listing" [ปิดประกาศ]. After a cancel it says "Cancelled: the seller kept the anos." and is back at step 2. A chat that already has an open trade starts no second one. Once the listing is closed the box starts no new trade, and a trade that is already open goes on as before.

The box itself puts the buyer's account id and the news of a started or released trade into the chat. The two traders read those as short grey lines.

## Chat

Menu entry "Chat" [แชท]. Messages are encrypted on the device, and the masterPod cannot read them, except in an event room, whose key it keeps: see the part Events. It does see who is in which chat and when messages are sent. A video is not encrypted on the device: the anoSphere's own servers convert and check it, and then it is kept encrypted, and only the wallets of the chat's members have its key. To play it, a wallet hands the masterPod the key of that one video, as for a video keeper.

### The kinds of chat

- A private chat: two people, or more when its creator invites others. Its title is the other people's usernames.
- A public room: it has a name, anyone can find it, and people ask to join.
- A chat about a listing, also called a marketplace chat: a private chat that "Connect" [ติดต่อ] on a listing made. Its title adds the trade, for example "You are selling N anos".
- A chat about a case: a private chat that an attestor started with the member about a case. Its title adds the kind of case.
- A help chat: the chat that a moderator starts after the member asked for help. See the last part below.
- An event room: the chat of the people who are coming to an event. See the part Events.

### The list and starting a chat

The list shows the chats, newest activity first. An unread chat has a bold title and a dot. The pencil button opens a page with three tabs:

- "Message someone" [ส่งข้อความถึงใครสักคน]: the member types a part of a person's name or username into the box "Name or username" [ชื่อหรือชื่อผู้ใช้]. From the second character on, a list of the people who match appears while they type, each with their photo, name and username: 20 at first, and "Show more" [แสดงเพิ่มเติม] brings 20 more. A tap on a person shows their card, then "Start chat" [เริ่มแชท]. The list holds only people who have finished setting up their anoPod, so somebody who is still being vouched or set up is not found yet, and the page then says "Nobody matches." [ไม่พบใครที่ตรงกัน] A name is found in the letters it was saved in: a name in Thai letters by Thai letters. The member's own anoPod is not in the list. "Start chat" opens the private chat the two already have, or makes one. A chat about a listing or a case does not count as that chat, and neither does a help chat.
- "Find public rooms" [ค้นหาห้องสาธารณะ]: a search box and the rooms, those with the most members first. Each has "Open" [เปิด] for a room the member is in, "Request to join" [ขอเข้าร่วม], or "Requested" [ส่งคำขอแล้ว] after asking.
- "New public room" [ห้องสาธารณะใหม่]: a name and "Create" [สร้าง].

While invites or requests wait, the row "Requests" [คำขอ] stands on top of the list. Its page lists the invites to the member, each with "Accept" [ยอมรับ] and "Decline" [ปฏิเสธ], and the requests to join the member's rooms, each with "Approve" [อนุมัติ] and "Decline". A person is in a chat only after accepting. Until then the chat's title shows them as invited.

### Inside a chat

- Enter sends a message, and Shift with Enter makes a new line. Under the member's newest message stands "Sent", then "Seen" once someone has read it.
- New messages arrive every 3 seconds. Older ones load when the member scrolls up, or with "Load older messages" [โหลดข้อความเก่ากว่า].
- Stickers: the smiling face in front of the message box opens the sets. A tap on a sticker sends it at once. The box for a comment under a post of a site has the same button.
- Photos: the paperclip in front of the message box opens the phone's picker, and the member can pick several photos at once. It is in every chat that has a message box: "Send photos or a video" [ส่งรูปถ่ายหรือวิดีโอ] where the chat also takes a video, and "Send photos" [ส่งรูปถ่าย] in a chat about a listing, a chat about a case and a help chat. After the pick a box shows the picked photos small, each with a cross that takes it out, and the buttons "Cancel" and "Send". Nothing is sent before "Send". Each photo then stands in the chat as a message of its own, with the word "Sending" until it has its tick. A photo is sent as a picture of 720 pixels at the most, and the picture check looks at it first: when the check stops a photo, the sender reads why in red above the message box, and nobody else sees anything of it. The other people's wallets show a photo by themselves. A tap on a photo opens it larger, with "Download" [ดาวน์โหลด] and "Close" [ปิด]. On an iPhone or an iPad "Download" opens the share sheet, whose Save Image puts the photo into Photos; elsewhere the photo is saved as a file. A member can send 50 photos in 24 hours, to all chats together; after that the red line says in about how long one more can be sent.
- A video: the same paperclip picks one video of up to five minutes, alone or with photos. A chat with one person, a group chat, a public room and an event room take a video, and no other chat does. A bar over the message box shows the upload, and its cross stops it. At the end the wallet sends the message by itself, and everyone in the chat reads "A video is on its way." while the video is converted and the picture check looks at pictures taken from it. Then it shows as a picture with a play button and its length, and a tap plays it in the chat. When the check stops it, the sender reads why in its place, and the others read "This video is not available." A member can send 10 videos in 24 hours, to chats and posts together.
- An account id in a message shows with a button that copies it, except for the two traders of a marketplace chat.

The menu with three dots at the top of a chat:

- "Invite someone" [เชิญใครสักคน]: only for the chat's creator, in a private chat and in a public room. The creator types a part of the person's name or username and taps the person in the list, as under "Message someone".
- "Invite an attestor" [เชิญผู้ยืนยัน]: only for the two traders of a marketplace chat, and only while their trade is in dispute and attestors have a case open on it. An invited attestor can read the whole chat.
- "Members" [สมาชิก]: the list of people in the chat.
- "Room picture" [รูปของห้อง]: only for the creator of a public room. The picture can be replaced, and it cannot be taken away.
- "Leave" [ออกจากห้อง]: for every member except the chat's creator. It asks nothing. The chat goes from the member's list at once, and the member no longer sees its messages or, in a marketplace chat, its trade box. To come back to a private chat the member has to be invited again and accept. To come back to a public room the member asks to join again. A listing's owner who left a chat about it comes back when the other person invites them again, with "Connect again" [ติดต่ออีกครั้ง] on the listing's page, and the owner accepts.

The creator of a chat about a listing is the person who pressed "Connect", so that person cannot leave it and the listing's owner can. The creator of a chat about a case is the attestor. The wallet has nothing that deletes a chat or removes another person from one.

### Editing and deleting a message

A tap on one of the member's own messages opens "Edit" [แก้ไข] and "Delete" [ลบ]. "Edit" is there for 15 minutes after the message was sent, and never for a sticker, a photo or a video. A photo is deleted from the box that a tap on it opens, which has "Delete" for the member's own photo. The message then carries the word "edited". "Delete" asks once and cannot be undone: everyone in the chat sees "This message was deleted" in its place, and a photo or a video is taken away for everyone.

In a chat about a listing and in a chat about a case no message can be edited or deleted, by anyone. Those chats can be evidence.

### Video calls

A chat with one person and a group chat have a button with a video camera at the top, beside the three dots: "Video call" [วิดีโอคอล]. A public room, a chat about a listing, a chat about a case and a help chat have none. In an event room the member who made the event has "Begin the event" [เริ่มอีเวนต์] in its place: see the part Events.

- The button opens a page with the picture of the member's own camera, a switch for the microphone, a switch for the camera, and "Start call" [เริ่มวิดีโอคอล]. The phone asks whether the wallet may use the camera and the microphone. Nobody is told anything before the member taps "Start call".
- The other people in the chat learn of the call only while their wallet is open. Then their wallet plays its sound, the chat's row in the list reads "Video call" with the button "Join" [เข้าร่วม], and the open chat has a bar at the top, for example "N started a video call", with the same button. No phone rings, and no notification is sent. "Join" leads to the same page, where the button is "Join call" [เข้าร่วมวิดีโอคอล]. Every member of the chat can start a call, and every member can join it.
- The call has the whole screen. At its lower edge are the microphone, the camera, the button "Chat" [แชท], and a red button that leaves the call. A phone, like every device with more than one camera, also has a switch between the front and the back camera there, and a computer has "Share screen" [แชร์หน้าจอ]. A person whose camera is off shows as their selfie with their username. The person who is speaking has a green border. A phone shows 6 people at a time and a wider screen 16. A swipe shows the next ones, and somebody who speaks comes to the first page. Everybody is heard all the time.
- A tap on a person's picture shows that person large, with the others small beside it. A tap on the large picture brings the pictures of equal size back.
- Sharing a screen: "Share screen" is there where the browser can share a screen, as the browsers on a computer can. The member taps it and picks, in the browser's own dialog, the whole screen, one window or one browser tab. The others then see the shared screen large and whole, with the people small beside it, and they hear its sound when the member ticked the box for the sound in that dialog. The member's camera stays on. A tap on a person shows that person large and the shared screen small, and a tap on the small shared screen makes it large again. The same button, which then reads "Stop sharing" [หยุดแชร์หน้าจอ], stops it, and so does leaving the call. One person shares at a time: while somebody shares, the button of the others is off. On a phone that is held upright a shared screen is as wide as the phone and therefore small; it is larger on a phone that is turned on its side.
- "Chat" opens the chat panel, and the call goes on: the chat's newest messages with a box to write a text, in the lower half of a phone's screen and at the right on a computer. A dot on the button means a message that the member has not read. The panel shows a sticker as its picture, a photo as the word "Photo" and a video as the word "Video". Sending a sticker, a photo or a video, editing or deleting a message, older messages and who has seen a message are on the chat's own page, after the call, since leaving the call's screen leaves the call. While the panel is open, the wallet plays no sound for a message of that chat.
- In a group chat the person who started a call is in charge of it while they are in it. Only that person has a button with three dots on each other person's picture, with "Take out of the call" [นำออกจากวิดีโอคอล] and "Turn off microphone" [ปิดไมโครโฟน], and only their red button asks: "Leave the call" [ออกจากวิดีโอคอล] or "End the call for everybody" [จบวิดีโอคอลสำหรับทุกคน]. While that person is not in the call, nobody has these. A call in a chat with one person has none of them.
- "Take out of the call" asks once. That person is then out of the call and reads "You were taken out of this call." They cannot join that call again, they stay in the chat, and they can join or start the next call.
- "Turn off microphone" turns that person's microphone off, and they read, for example, "N turned your microphone off." They can turn it on again themselves. Nobody can turn another person's microphone on.
- "End the call for everybody" asks once and then ends the call for everybody who is in it: each of them reads "The call has ended".
- A call takes 200 people. One more reads "This call is full".
- A member who answered the phone's question with no can join all the same, and then only watches and listens. To be seen and heard, they open the page again and allow both.
- While the wallet is not on the screen, the phone gives it no picture of the camera, and the others see the member's selfie.
- When the connection is cut, the screen says "Reconnecting…", and the call comes back by itself. When it does not come back, the screen says "The call was lost" and has "Join again" [เข้าร่วมอีกครั้ง].
- The red button takes the member out and nobody else. Closing the wallet, loading its page again and the end of the login do the same. The call is over when the last person has left it, and within about a minute the chat stops showing it. A member who leaves the chat during a call stays in that call until they leave it.
- Picture and sound are encrypted on the device, as the messages are, a shared screen and its sound too: only the members of the chat can see and hear a call; for an event's video call, see the part Events. Nothing of a call is recorded, and afterwards the chat shows nothing of it.

### Help: a chat with the moderators

Menu entry "Help" [ความช่วยเหลือ], once the anoPod is vouched and set up. The page has one button, "Ask for help" [ขอความช่วยเหลือ]. It sends the moderators a help request with no message in it: they see only who asks and when. A member has one help request at a time and cannot take it back. Under the page's box are the two links "Terms of Service" [ข้อกำหนดการให้บริการ] and "Privacy Policy" [นโยบายความเป็นส่วนตัว], as on the first page.

- A moderator then starts a help chat with the member and asks how they can help. The member is in it at once, with nothing to accept: the wallet plays its sound, the notification "A moderator has started your help chat." arrives, and the Help page names the moderator and has the button "Open the chat" [เปิดแชท]. In the Chat list the chat reads "Help chat" [แชทช่วยเหลือ]. Other moderators can join it.
- In a help chat nobody is invited, no message can be edited or deleted, and nobody can leave while it goes on. Only a moderator ends it.
- After the end nobody can write in it. It stands in the Chat list under "Ended" [จบแล้ว], and the chat itself says until which day it can be read: 30 days from its end. Then it is deleted for everyone. Before that, everybody in it has "Leave" in its menu, which takes it out of that person's own list. The Help page offers "Ask for help" again.
- No sound, email or phone call tells the moderators: they see a help request when they have the moderators' wallet open. A person who cannot log in cannot ask here: after a lost passkey the way is the recovery.

## Events

Menu entry "Events" [อีเวนต์]. An event is a video call at a day and a time that a member sets. Every member whose setup is complete finds it on the Events page and can come, and so can a business pod. Each event has an event room: a chat room for the people who are coming, in which the event's video call takes place.

An event is public: every member sees its name, what it is about, its time, its picture, who made it and how many are coming. An event room is not private as the other chats are. While the event is on the Events page, any member can come and read its event room, with what was written before, and so that one tap is enough to come, the masterPod keeps the room's key. So the masterPod could read what is written in an event room and could see and hear its video call, which it cannot in any other chat.

### The Events page

- At the top are "All" [ทั้งหมด] and "Yours" [ของคุณ], which keeps the events that the member made and those that the member is coming to, and a menu with three orders: "Starting soonest" [เริ่มเร็วที่สุด], with which the page opens, "Newest" [ใหม่สุด] and "Most people coming" [คนเข้าร่วมมากที่สุด]. In each order an event that is running stands first.
- Each event is a card: its picture, its name, the day and the time with how far away it is, for example "in 3 hours", who made it, and how many are coming, for example "4 coming". Small labels say "Yours", "You're coming" and "Happening now". A tap opens the page of the event.
- The time is shown in the time of the member's own phone or computer. An event set for 19:00 in Bangkok reads 21:00 of the same day in Tokyo.
- The page holds the events that are not over. An event is over when its video call has ended, and one that was never begun is over two hours after its time. A cancelled event goes at once. The page reads the list again every minute by itself.
- "New event" [อีเวนต์ใหม่], on a phone the round button with a plus, opens the form.

### Making, changing and cancelling an event

- The form asks for a name of up to 100 characters, what the event is about in up to 2,000 characters, the date and the time, which must lie ahead, and a picture when the member wants one. The picture check looks at the picture first, and when it stops the picture, the event is made without one. "Create event" [สร้างอีเวนต์] makes the event and its event room, and the event is on the page at once.
- A member can have ten events on the page at one time. One more is refused until one of the ten is over or cancelled.
- Until the event has begun, the member who made it has "Edit" [แก้ไข] and "Cancel the event" [ยกเลิกอีเวนต์] on the page of the event. When the time changes, everybody who is coming gets a notification. "Cancel the event" asks once and cannot be undone: the event leaves the page, everybody who is coming gets a notification, and the event room stays a chat room.
- Nothing checks the words of an event, and the wallet has no button that reports one. Only the member who made an event can take it off the page.

### Coming to an event

- The page of an event shows its picture, its name, the time, who made it, how many are coming and what it is about. "I'm coming" [ฉันจะเข้าร่วม] puts the member into the event room at once. Nobody approves it.
- Until the event is over or cancelled, a member who is coming has "Open the event room" [เปิดห้องอีเวนต์] and "I'm not coming" [ฉันไม่เข้าร่วมแล้ว], which takes the member out of the event room. The member can come again while the event is on the Events page. Once the event is over or cancelled, the page keeps "Open the event room" alone, and the member leaves with "Leave" in the room's menu.
- While the event is running, the page reads "Happening now" and has "Join" [เข้าร่วม] for every member, also for one who is not coming yet.

### The event room

- It is a chat like a group chat: messages, stickers, videos, editing and deleting, as the part Chat tells them. Its title is the event's name, its picture is the event's, and under the title stands the event's time. Its menu with three dots has "Event page" [หน้าอีเวนต์].
- Nobody can be invited into it, and nobody asks to join: "I'm coming" is the only way in. "Leave" [ออกจากห้อง] does what "I'm not coming" does. The member who made the event can leave only once the event is over or cancelled.
- After the event the room stays a chat room for the people in it, until each of them leaves it.

### When the event begins

- Only the member who made the event can begin it. The event room shows that member "Only you can begin this event." with the button "Begin the event" [เริ่มอีเวนต์], which opens the page before a video call, where the same button starts the call. That member decides when: earlier or later than the set time both work. That member is in charge of the call, as the person who starts a call in a group chat is.
- Everybody who is coming is told. In an open wallet the sound plays within some seconds, the event room has a bar, for example "N began the event", with "Join", and a notification says that the event has begun. A phone on the member's list of the page "Security alerts" [การแจ้งเตือนความปลอดภัย] shows a notification with the event's name, also while the wallet is closed. A phone that the member has taken off that list with "Take off" shows none, from that tap on. A member with no phone on that list is told in the open wallet alone, and the page of an event says so.
- Everybody but the member who made the event joins with the microphone off and reads "You join with your microphone off. Turn it on when you want to speak." The rest is a video call as the part Chat tells it.
- From one hour before the set time until the event is over, the menu entry "Events" and its tile on Home carry a dot, and "Things to do" on Home has a line, for example "N begins in 40 minutes", which opens the event room.
- The event is over when its video call has ended: the member who made it ended it for everybody, or the last person left. If that happened by mistake, that member can begin the call again in the event room with "Begin again" [เริ่มอีกครั้ง], and the people in the room are told again. The Events page does not show the event again. An event that was never begun and whose two hours have passed can still be begun by the member who made it, and stands on the Events page again while its video call runs.

## Cases

An attestor is a person who checks what the ledger holds back until someone has looked at it. A case is where an attestor and a member meet over one such thing. A member does not open the cases told here: attestors open them, or, after a recovery, the wallet files one. (The recovery case that a locked-out member opens is another thing, told in the part on recovery.) Nothing in a case moves anos by itself. What moves them is what two attestors sign.

Menu entry "Cases" [เคส]. The page lists the member's cases, newest first, of three kinds:

- "Assisted trade" [การซื้อขายแบบมีผู้ยืนยัน]: an attestor checks a transfer out of the member's assisted account.
- "Escrow dispute" [ข้อพิพาทเอสโครว์]: attestors decide an escrow trade that one side disputed. Both the seller and the buyer see the case.
- "Recovery: moving your money" [การกู้คืน: การย้ายเงินของคุณ]: after a recovery, attestors check the member before the anos of the old accounts move.

A case's status is "Open" [เปิดอยู่], "In review" [กำลังตรวจสอบ], "Decided" [ตัดสินแล้ว] or "Dismissed" [ถูกยกคำร้อง]. A dismissed case is closed for good and names a reason, such as that the selfie or the documents did not match, or that the member did not join the call. A case's page refreshes every 15 seconds.

What a member does on a case's page:

- In a case on an assisted transfer: the button "Share my lookup id" [แชร์รหัสค้นหาของฉัน]. The lookup id is the one-way hash made from the birth record at setup. With it the attestor can open the member's recovery selfie and details and compare them with the member on a video call. Nothing but the lookup id leaves the device. "See the transfer" [ดูการโอน] leads to the transfer.
- In a dispute case: under "Evidence" the member picks pictures, such as screenshots and photos of receipts, and uploads them. Only JPEG, PNG and WebP pictures are taken, and the wallet makes each one smaller before it is sent. They are encrypted so that only the member and the attestors of this case can open them. When the case closes, the attestors' copies are deleted and nothing more can be added.
- In a recovery case: the page shows how many of the two attestors have signed, the video call with "Join the video call" [เข้าร่วมวิดีโอคอล] once one is set up, and the accounts that are being moved.
- In every case: under "Chat with the attestor" an attestor who wants to chat shows with "Accept" [ยอมรับ] and "Decline" [ปฏิเสธ], and a chat that exists has "Open chat" [เปิดแชท]. An attestor starts that chat. The member cannot start it.
- The timeline at the bottom lists what has happened in the case, with the link of a scheduled video call.

How a case ends: for an assisted transfer two attestors sign and the transfer is written in the next round. For a dispute the anos are released to the buyer, or they return to the seller. For a recovery the anos move to the member's new accounts.

## The transaction history and notes

The button "Transaction history" [ประวัติธุรกรรม] at the bottom of an account's page lists what was written for that account, newest first, 20 at a time with "Show more" [แสดงเพิ่มเติม], under a heading for each day. The dates can be narrowed to a range. An escrow trade, an assisted transfer or a locked transfer that still waits is not in this list. It is on the account's page.

A row says what happened in plain words, such as "Sent", "Received", "Escrow released", "Staked with the fund", "Paid to the fund" for a business pod's license payment, or "Moved to a new account", often with the other account's id, and the amount with a plus or a minus. A payment on a business's site stands there as a transfer, with no word of its own. A tap on a row opens its details.

A member can put a note on a transaction, with "Add a note" [เพิ่มบันทึก] in the row's details: a kind (bought, sold, received as income, or another), the money paid or received with its currency, and a memo. Notes are private: they are encrypted with the member's own key. A note can be changed with "Edit" [แก้ไข] and removed with "Remove" [ลบ].

The page "Noted transactions" [ธุรกรรมที่บันทึกไว้], from the button on the Wallet page, lists all notes of all accounts, with totals for each currency and "Download as CSV" [ดาวน์โหลดเป็น CSV]. It shows the newest 1,000 notes.

## Stakes, the DAO and the Guardians

### A stake

A stake is anos sent to the fund for a purpose. It is made from a spending account's page: the send form with the kind "stake" [วางหลักประกัน], then "Stake for" [วางหลักประกันเพื่อ] and the amount. Every member can stake for two purposes:

- "daoVote" [โหวต DAO]: one vote in the DAO for each staked anos.
- "guardian" [ผู้คุ้มครอง]: one vote on fund proposals for each 1,000 anos. A guardian stake goes in whole thousands only.

The other purposes show only for a member who was appointed to that role.

A stake leaves the account for good, and a member cannot take it back. The box before it says so: "A stake stays with the fund. It comes back only through a fund proposal that the guardians vote for." The box also says that a DAO stake is locked for one month since the member's last vote, and a guardian stake for one year. Staked anos show in the balance card under "Staked" [วางหลักประกันไว้].

### The DAO

Menu entry "DAO". The DAO is everyone who has staked anos for DAO votes. A DAO proposal is a text that the community votes on. An accepted proposal records what was decided. It moves no anos and changes nothing by itself.

- A member with DAO votes can post one, with "New proposal" [ข้อเสนอใหม่] (a round plus button on a phone): a title of 100 characters at most and a text of 5,000 at most. Posting counts as the member's own support. A member can have one pending proposal at a time.
- A new proposal is "Pending" [รอดำเนินการ]: it collects support. A member supports it with the button "Support with N votes" [สนับสนุนด้วย N โหวต], where N is the number of their votes.
- With enough support it is "Open for votes" [เปิดให้โหวต]: members vote "For" [เห็นด้วย] or "Against" [ไม่เห็นด้วย].
- Then it is "Accepted" [ได้รับการยอมรับ] or "Rejected" [ถูกปฏิเสธ]. A proposal that did not get enough support in time is "Expired" [หมดอายุ].
- How much support is needed, how long each stage lasts and how many votes it takes to post stand in the notice at the top of the DAO page and under the form of a new proposal.
- A member acts once in each stage, and neither a support nor a vote can be undone. The votes that count are the ones the member had when the proposal was posted. Anos staked later count from the next proposal.
- Votes and supporters are public, with usernames.

### The Guardians

The card "Guardians" [ผู้คุ้มครอง] on the DAO page opens the Guardians page. A guardian is a member with a guardian stake. Guardians decide what the fund pays: one of them posts a fund proposal, a list of payments each with an account, an amount and a reason, and the guardians vote for or against for a set time. The proposal passes when a set share of the votes are for it, and the next round then moves the anos. The page's notice gives that share and that time.

- One fund proposal can be open at a time.
- Posting and voting ask for the passkey. A vote cannot be undone.
- A member with no guardian stake can read everything on the page. It tells them how to become a guardian.

## The Account page

Menu entry "Account" [บัญชี], page title "Your account" [บัญชีของคุณ].

### "Account recovery" [การกู้คืนบัญชี]: the recovery selfie and details

These are what a moderator would use to give a member their anoPod back after a lockout, and what an attestor compares with the member in a case. The more a member adds, the easier a recovery is.

- Two rows, "Recovery selfie" [เซลฟี่สำหรับกู้คืน] and "Recovery details" [ข้อมูลสำหรับกู้คืน], each with a count of what is on file. They open one walkthrough of seven steps: a selfie, a photo of an ID, an email, a phone number, a friend or family member, a bank account, and anything else, ending with "Finish" [เสร็จสิ้น].
- The first time, the photo of an ID, the email, the phone number and the friend or family member are needed. The bank account and the last step are optional. One visit takes up to five selfies and up to five other photos.
- Everything is encrypted on the device before it is sent. Nobody at anoPod can read it, and the member's own wallet cannot show it again either: the pages only count what is on file. It is opened only in a recovery the member asks for, or in a case.
- A member can add more at any time. The wallet has nothing that takes a selfie or a detail off the file.

### "Passkeys" [พาสคีย์]

The page lists the anoPod's passkeys: the main one, which the anoPod was made with or which came from its last recovery, and the added ones under their names. Every passkey unlocks the same anoPod.

- Under the heading "Add a passkey" [เพิ่มพาสคีย์] a member adds a spare: another security key, or a passkey kept with Apple when the first one is kept with Google. It takes a name of 1 to 40 characters and three taps, each with a button of its own: "Confirm with a passkey I have" [ยืนยันด้วยพาสคีย์ที่ฉันมี], "Save the new passkey" [บันทึกพาสคีย์ใหม่] and "Check and finish" [ตรวจสอบและเสร็จสิ้น]. All three have to be done within ten minutes, or the member presses "Start again" [เริ่มใหม่อีกครั้ง].
- The new passkey has to be saved in a different place from the ones the anoPod has. A place that already holds one refuses a second.
- An added passkey can be renamed. The wallet has nothing that removes a passkey.

### "Public ledger id" [รหัสตัวตนสาธารณะ]

A member types their birth record again and presses "Check" [ตรวจสอบ]. The page says whether it gives the same id as at setup. Nothing typed is sent. When the ids differ, the page cannot say which answer is off, since the answers of setup were never stored. Capital letters and extra spaces make no difference.

### "Sound: on" [เสียง: เปิด]

A switch, not a page. The wallet plays one short sound when a chat message from someone else or a new chat request arrives while it is open, when a video call starts in one of the member's chats, when a site that the member follows goes live, and when a moderator starts the help chat that the member asked for. The row reads "Sound: on" or "Sound: off" [เสียง: ปิด], and a tap changes it for the phone or computer at hand.

### "Security alerts" [การแจ้งเตือนความปลอดภัย]

Security alerts tell a member by email and on the phone when a transfer starts to wait in a guarded, vault or assisted account, and when a recovery is started in their name. The point is that the member can cancel a transfer that is not theirs.

- Email: the member types an address and presses "Send the code" [ส่งรหัส]. A six-digit code goes to it and is good for 10 minutes. The email counts once the code is typed back with "Confirm" [ยืนยัน]. "Send a new code" [ส่งรหัสใหม่] works after a minute.
- Phones: the button "Turn on alerts for this phone" [เปิดการแจ้งเตือนสำหรับโทรศัพท์เครื่องนี้] shows only where the wallet was opened from the phone's Home Screen. In a browser tab the page tells the member to put the wallet on the Home Screen first: on an iPhone from Safari's Share menu, on Android from Chrome's menu with the three dots. On a computer it says to open the wallet on the phone. A phone on the list is also told when an event that the member is coming to has begun. A phone that is being taken off is not: from the tap on "Take off" it shows no notification of an event.
- "Take off" [นำออก] does not remove a confirmed email or a phone at once. It sets the day on which it comes off, and until that day it still gets every alert. The page names the day, and "Keep" [เก็บไว้] undoes it. This is so that a thief who gets into a wallet cannot switch the alerts off. An email that was never confirmed goes at once. Every email and phone on the list is told when the list changes.
- There is a limit on how many emails and phones a member can have. Alerts by text message are not there yet: the page says "Coming soon."

### "anoScore"

The last row of the page. It opens nothing. Its title is "anoScore: Level N" [anoScore: ระดับ N], with the member's own level in the place of N, and under it stands: "Your level in the anoSphere. It grows as you take part and as other members choose to engage with you." The wallet says nothing more about how a level is reached.

The wallet also shows another person's level beside their username, as "Level N" [ระดับ N]: on a listing's card and on a listing's page in the marketplace, beside each person on the chats' page "Requests" [คำขอ], beside the people who ask to follow and the followers on the followers page of a personal site, and at the top of a site. Everybody starts at "Level 1" [ระดับ 1]. A level that has changed shows once the wallet is opened anew.

## Recovery after a lost passkey

A recovery is for a member whose passkey is gone for good. It is not a password reset. It brings back the anoPod, and it moves the anos of the old accounts to new ones. It takes people: moderators, the bankers and two attestors.

### First: is the passkey really gone

On the first page, "Recover account" [กู้คืนบัญชี] opens a page with two cards: "I'm locked out" with the button "Start" [เริ่ม], and "Continue a recovery" [ดำเนินการกู้คืนต่อ] with the button "Continue" [ดำเนินการต่อ].

"Start" first opens the walk "Find your passkey first" [ค้นหาพาสคีย์ของคุณก่อน]. It names, one screen at a time, the places a passkey may be: the device at hand, with the button "Try Log in now" [ลอง "เข้าสู่ระบบ" ตอนนี้], which has to be tried before the walk goes on; the device where the anoPod was made; the member's Apple or Google account; a spare passkey. Only a member who ticks "I've tried all the steps. My passkey is gone." [ฉันลองทุกขั้นตอนแล้ว พาสคีย์ของฉันหายไปแล้ว] goes on. A member who finds the passkey just logs in.

### Opening a case

1. The member types their birth record, the same as at setup. The wallet finds the anoPod from it and names its username. When nothing is found it says so and asks to check each field against the birth certificate.
2. The member gives an email and a phone number where a moderator can reach them. Both are needed.
3. "Open my case" [เปิดเคสของฉัน] makes a new passkey on this device. The member must keep this device: that passkey unlocks the case while the recovery runs, and at the end it becomes the anoPod's passkey. The old passkey is then gone for good.

A device that still has a passkey of the anoPod opens no case: the page says that the member is not locked out. One anoPod has one open case at a time.

### What happens then

The page "My recovery" [การกู้คืนของฉัน] shows the case's status and a timeline. To come back to it later the member uses "Continue a recovery", on the same device.

- A moderator contacts the member, meets them on a video call and compares them with the recovery selfie and details. Two moderators have to approve. A case can be dismissed, with a reason, and the member may then open a new one.
- Then the bankers send their parts of the member's key. They are separate people who each keep one part, and 6 of them have to send theirs. The status counts the parts that have arrived.
- When enough are in, the page shows "Finish your recovery" with five steps, each with one button. All of it happens in the tab that is open, a step that fails can be run again, and after a reload of the page the member starts again at the first step: "Combine" [รวมส่วนแบ่ง], "Get back in" [กลับเข้ามา], "Move my money" [ย้ายเงินของฉัน], "Make the new key" [สร้างกุญแจใหม่] and "Complete my recovery" [ทำการกู้คืนของฉันให้เสร็จสมบูรณ์].

### The anos of the old accounts

The keys of the old accounts were lost with the old passkey, so those accounts can no longer send. Each shows as "Lost with the old passkey". The step "Move my money" opens a new account of the same type for each old account that holds anos and files a move of the whole balance. Two attestors check the member and sign, in a case that shows under Cases. A move out of a guarded account then waits 7 days, and one out of a vault account 30 days. Under the lost account the wallet says how far the move is, and at the end that the anos moved to the new account.

## Joy

Menu entry "Joy". It opens the Joy screen, which has two icons with a name under each: "anoCut", the wallet's video editor, which the next part tells, and "joyChat", which opens the chat with Joy. Joy is the wallet's AI. The chat's page says so in one line: "Joy is an AI. What you write to her and the pictures you send her leave your wallet to be answered."

- There is one chat. The member writes in the box at the bottom, and the answer shows while it is written.
- The chat is kept encrypted in the browser of the device at hand, and nowhere else. It is still there after the page is loaded again and after a new login. It is not on another device or in another browser.
- "New chat" [แชทใหม่] empties the chat after a box that asks. It cannot be brought back, and its pictures go with it.
- Joy can search the web. Under such an answer stands "Sources" with links that open in a new tab.
- Joy can have a picture made. It stands in the answer with the button "Download" [ดาวน์โหลด]. On an iPhone or an iPad the button opens the phone's share sheet, where the picture can be saved to Photos. Elsewhere the picture is saved as a file.
- The paperclip left of the box adds one picture to a message, which still needs words. An x takes the picture off again. Joy sees it once, with that message.
- While the box is empty, the round button is a microphone. A tap opens the keyboard, and the box says "Tap your keyboard mic" [แตะไมค์บนแป้นพิมพ์]. The member taps the keyboard's own microphone and speaks: the wallet cannot start voice typing itself. Not in the Home Screen app of an iPhone before iOS 26.
- "Memory" [ความจำ] opens the page "Joy's memory of you" [ความจำของ Joy เกี่ยวกับคุณ]: a short text that Joy reads with every message and adds a line to when she learns something worth keeping. It is the member's: they can change it and press "Save" [บันทึก], or press the red "Delete all" [ลบทั้งหมด], which cannot be undone. The page shows how full it is. The text is stored encrypted, and nobody at anoPod can open the stored file.
- A temporary limit holds how much an anoPod can ask of Joy and the AI models together, which the part on anoTools tells under its limits. At it the page says so, and at what time the limit resets.

## anoCut

anoCut is the wallet's video editor. A member picks videos, taps what should be done with them, may write Joy one sentence for anything else, and gets one edited video back. It opens by the icon "anoCut" on the Joy screen. The page says: "Pick up to 5 videos, 5 minutes together at the most. Tap what you want done, and anoCut makes one video of them."

- "Pick videos" [เลือกวิดีโอ] opens the phone's own picker, in which several videos can be picked at once. A video that would make the videos together longer than 5 minutes, a sixth video and a file that is too large are left out, and the page says so. The page lists the videos in the order in which they are joined, and the cross beside a video takes it out again.
- A video is uploaded as the phone's own file, one video after the other, which takes minutes for a long video. Each video's line says how far it is, such as "Uploading: 42 percent, about 4 minutes left." The wallet has to stay open on the screen until the videos are uploaded. When the connection is lost, the upload waits and goes on by itself. After its upload a video is prepared, and then its line says "Ready."
- A file that is no video, and a video that is too long, has a red line and has to be taken out. When the wallet was closed or loaded again during an upload, the video's line says "The upload of this video stopped. Take it out and pick it again."
- Under "What anoCut should do" stand five things to tap. Three are tick boxes: "Cut the pauses" [ตัดช่วงที่เงียบออก], "Remove background noise" [ลบเสียงรบกวนพื้นหลัง] and "Captions of what is said" [คำบรรยายตามเสียงพูด]. Under "Music" the member taps up to 3 categories, which stand under "Mood" and "Style". Under "A face effect" a tap on a category shows twelve face effects as small pictures with their names, and "Show others" [แสดงแบบอื่น] brings twelve others. A tap on an effect chooses it, and a second tap takes it away again. An edit has one face effect at the most.
- Under "Anything else" the member can write Joy one sentence for what the five do not cover, such as cutting a part out, adding a sticker, a text or an effect, changing the look or the speed, or how one video changes into the next. While Joy cannot read sentences, the page has no such box.
- "Make my video" [สร้างวิดีโอของฉัน] starts the edit, once every video is ready. The page then says where the edit stands: waiting, with how many edits are in front of it, reading the videos, Joy reading the sentence, or making the video. Nothing can be changed meanwhile. The member can leave the wallet: a notification says when the video is ready, and another when it could not be made. Each leads back to the page.
- When the video is ready, the page plays it, and under it stands "Download" [ดาวน์โหลด]. The button reads the whole video first, and the page says how far that is. On an iPhone or an iPad it then opens the phone's share sheet, where the video can be saved to Photos. When the video took more than a few seconds to arrive, no sheet opens, and the page says "The video is ready. Tap Download again." A second tap on the button opens the sheet at once. Elsewhere the video is saved as a file. anoCut does not put the video among the member's keepers.
- Under the video stands "What Joy did": what Joy did with the sentence and what she could not do, how many pauses were cut, what was cut because of the sentence, what became of the music, and each thing that was left out, with why.
- The member can change what is tapped, or the sentence, and press "Make it again" [สร้างอีกครั้ง]: a new video is made from the same uploaded videos. "Start over with new videos" [เริ่มใหม่ด้วยวิดีโอใหม่] deletes the uploaded videos and the finished video, after a box that asks, and the page is empty again.
- A member has one edit at a time. "Your videos and the finished video are deleted 24 hours after you last used this edit."
- A sentence to Joy counts toward the temporary limit for Joy and the AI models, which the part on anoTools tells under its limits. At that limit the edit is not started, and the page says at what time the limit resets.

## Notifications

Menu entry "Notifications" [การแจ้งเตือน], with the number of unread ones. A notification is one line about something that happened to the member's anoPod, such as a chat invite, a case, a waiting transfer or a new passkey. The page lists them, newest first, and most kinds are links to what they are about.

The number counts all unread notifications of the anoPod. Home shows it too, on the tile of that name and in the heading of its Notifications list, and both open the page. The wallet reads what is new every 5 seconds, so the number and the open page change by themselves. A notification by itself plays no sound.

- Six filters at the top: "All" [ทั้งหมด] and one for each group of kinds, "Security" [ความปลอดภัย], "Chat" [แชท], "Cases" [เคส], "Vouching" [การรับรอง], which reads "Approval" [การอนุมัติ] in a business pod's wallet, and "Sites" [ไซต์]. One is on at a time.
- A row has a round icon for its group, the notification's sentence and under it the time. The sentence names no person, chat, account or case; only those about an anoCloudTool name a member and the tool, four of anoShare name a member, and the three of an event name the event while the member is in its event room. Where a row is a link, the whole row is the link.
- Opening the page marks every notification read, and the number goes away. There is no button for it. The rows that were unread keep a dot and bold words until the member leaves the page. While such rows are there, those at the top stand under the heading "New" and the rows after them under "Earlier". A notification that arrives while the page is open shows the same way.
- A login loads the newest 30 notifications. While older ones are left, the button "Show older" [แสดงรายการเก่ากว่า] under the rows brings 30 more with each tap.
- Nothing in the wallet deletes a notification, turns a kind off, or marks a single row read or unread. The page has no refresh button.

The kinds by group, and where a row leads:

- "Security": "A passkey was added to your anoPod" leads to the page "Passkeys" [พาสคีย์], "A transfer is waiting to leave one of your accounts" to that account's page, "Your security alerts were changed" to the page "Security alerts" [การแจ้งเตือนความปลอดภัย]. "A recovery is moving anos out of one of your accounts" and "A recovery was started for your anoPod" are no link.
- "Chat": an invite to a chat room and a request to join the member's room lead to the page "Requests" [คำขอ]. An accepted or declined invite and an approved join request lead to the chat. A declined join request is no link. A help chat that a moderator has started leads to the Help page.
- "Cases": a case was opened on the member's assisted transfer or escrow dispute, a video call was scheduled for a case or a recovery, a case was decided or dismissed. Each leads to the case's page.
- "Vouching": a request to vouch for someone leads to the page "Vouch requests" [คำขอรับรอง]. A seed's vouch or decline and the member being vouched are no link. A business pod's three kinds, a moderator's first approval, a decline and the second approval, lead to its page of the approval.
- "Sites", twelve kinds, most of which lead to a site. A report that a moderator upheld or dismissed leads to the site of the business that the member reported. A post that a moderator took down, and the three months as pending anoCheck that started again, lead to the business's own site. The three of a request to follow a personal site and the two of a comment are told in their parts. A payment on a business's site leads to the business's Payments page. That a video is posted, or was not posted, leads to the member's own site.
- Under "All" alone, the five of an anoCloudTool: an invitation leads to the anoTools screen; a yes or a no to an invitation leads the owner to the page "People" [ผู้ใช้ร่วม]; that the member was removed from a tool, or that its owner has deleted it, is no link. And one of the tool maker: that Joy has answered there leads to the tool maker. And two of a video keeper: that it is saved leads to the keeper, and that it could not be saved leads to the page "Upload keepers" [อัปโหลด keeper]. And eight of anoShare: an invitation to see what a member shares, and the yes or the no to the member's own invitation, lead to the anoShare page; newly shared keepers lead to the page of what that member shares; new comments lead to the keeper in that anoCircle; and that a video is shared, was stopped by the picture check or could not be shared leads to that keeper. And three of an event, for the people who are coming: that it has begun, that it was moved to another time and that it was cancelled lead to the page of the event. And two of anoCut: that the member's video is ready, and that it could not be made, lead to the anoCut page.

## The Log page

The last menu entry, "Log" [บันทึก], lists the newest 40 calls the wallet made to its servers and their answers, for finding out what went wrong. The reads that the wallet repeats by itself every few seconds are not listed, and neither are the parts of a video's upload. The list is emptied by its own button, by Lock and Update, and when the tab closes.

## What cannot be undone

- The birth record given at setup, and the public ledger id made from it.
- The username, the name and the selfie of the profile: the wallet has no page that changes them.
- An anos account: it stays on the ledger, and its type stays.
- A transfer that is written. A plain transfer from a spending account waits for nothing, so it cannot be stopped.
- In an escrow trade: a release, a cancel and a dispute.
- The cancel of a transfer that waits in a guarded, vault or assisted account.
- A stake. It returns only by a fund proposal that the guardians vote for.
- A support or a vote in the DAO, and a guardian's vote.
- A closed listing. A cancelled event. A deleted chat message. A new chat with Joy, and the delete of her memory. In anoCut, "Start over with new videos" [เริ่มใหม่ด้วยวิดีโอใหม่].
- A business pod's kind, name, country and registration number. A license payment. A payment on a business's site: only the business can send the anos back.
- A personal site once it is created. A declined request to follow and a removal are not final: the person can ask again.
- An unfollow: the posts that left the anoBox do not come back. A post deleted from the anoBox, and a kept post that went with its folder.
- A deleted post, and a deleted comment with the replies under it.
- A recovery: the passkey made for the case takes the place of the old one.
- A vouch, a recovery selfie or detail on file, an added passkey and a saved keeper: the wallet has nothing that removes them.

## FAQ: known troubles

- The device shows an error when a passkey is made or used, saying that the request is not allowed. The wallet cannot tell three causes apart: the member closed the device's passkey box; the device has no passkey for the wallet; or the wallet was opened from a link inside another app, like the Google app on an iPhone, where a page cannot reach the passkey. For the last one the member opens Safari or Chrome itself and goes to the wallet there.
- A member taps "Log in" [เข้าสู่ระบบ] on a new phone and no passkey shows. The passkey is where the anoPod was made, and with the Apple or Google account of that phone. On an Apple device it is in the Passwords app, on Android or in Chrome in Google Password Manager under Passkeys. The walk "Find your passkey first" [ค้นหาพาสคีย์ของคุณก่อน], behind "Recover account" [กู้คืนบัญชี] on the first page, goes through every place. A recovery is only for a passkey that is gone for good.
- The wallet says that the passkey gave no PRF output, or that it does not report PRF support. That device, browser or passkey store cannot make the kind of passkey the wallet needs.
- The box "You are logged out" comes up. The login ended after some hours, or the anoPod logged in again somewhere else. The member logs in again.
- A chat page says "No chat keys in this tab: unlock again." The member presses "Lock" [ล็อก] and logs in again.
- The camera does not open. The page says so and offers "Or pick a photo" [หรือเลือกรูปถ่าย]: the member picks a photo from the phone instead.
- The trade box in a chat says "Cannot check right now". The wallet could not reach the validators and is trying again. A buyer does not pay until the box says that the anos are in escrow.
- The chat with Joy is gone. It is kept only in the browser of one device. It is not there on another device or in another browser, and "New chat" [แชทใหม่] empties it.
