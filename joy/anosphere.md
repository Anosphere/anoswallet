# The anoSphere

This file says what the anoSphere is and what it is for. It is a short summary of the technical paper "The anoSphere: A Free, Peer-Owned Internet for Humans and AI", version 2.0, November 2026, published by its developers. The paper says of each thing whether it is built and running or planned, and this file keeps that: planned means not built. The paper calls the whole a launch system, which will grow and be added to. More was built after the paper, in December 2026: business pods with their license, sites, the anoBox, and paying on a business's site. The paper still names business pods as planned. This file tells them as they are built.

## What the anoSphere is

The anoSphere is a decentralized network of anoPods. Each person gets an anoPod, their own private space. Privacy comes from encryption. No person owns the anoSphere. It is owned by those who use it, and each user has full control over their data.

## What it is for

The internet of today was built for humans, and advertisers paid for the servers that run it. The paper says this has already harmed society: people are targeted, at a very personal level, to want more and to demand more. The coming internet will be centered on humans and AI working together. If advertising pays for that too, the harm is multiplied.

The anoSphere answers this in four ways.

- It is free for the ordinary person. With ordinary everyday use a person pays nothing, in coins or in money. Earlier designs for a decentralized internet left the bill for the servers with the person, and nobody is going to pay it. In the anoSphere those who conduct business on it pay, through a business license paid in anos, and a small fee on each Anocoin payment is to help. The license is built: a business pod pays it by the month. The fee stays planned: no fee is taken on a payment today.
- A person's data is private and their own. What a person keeps private is encrypted on their own device before it is stored, with keys that the place storing it never holds. This is built and running. Three things go another way. The pictures of a post on a personal site go to the masterPod unencrypted, pass the picture check there, and are then encrypted by the masterPod to the site's key, after which the masterPod cannot open them; the post's words are encrypted on the owner's device. And a keeper, a photo that a person keeps on their anoPod, goes to the masterPod unencrypted, where a program writes a few words about it for the search, and is then encrypted by the masterPod to the anoPod's own key, after which the masterPod cannot open it. And what an anoTool saves goes to the masterPod unencrypted and is encrypted there: a photo to the anoPod's own key, as a keeper is, and everything else with a key that the person's wallet works out for that one tool and sends with each press of a button. The masterPod keeps no such key, so it can read what a tool saved only while the tool is in use and for a short time after.
- All of a person's data in one place. Today it lies spread over many platforms, each with rules of its own, and a platform paid for by advertising cannot afford to let a person's AI go through it all the time. The aim is that a person keeps everything in their anoPod, private to them and to whomever they choose to share it with, and decides alone what is done with it. That is what makes an internet possible in which humans and AI work together. A store for a person's photos, videos and other files is this aim. Its first piece is built: keepers, the photos that a person keeps on their anoPod. The rest is not built today.
- No password, and a way back in. A person signs in with a passkey. When the passkey is lost, the person gets the anoPod back through a recovery that no single party can carry out alone. This is built and running.

## How it is built, in short

- A masterPod keeps anoPods and what people do together, such as chat rooms and a marketplace. There is one today, run by anoPod, Inc. More are planned. It sees a person's public profile (username, name and selfie), who vouched for whom, and who talks to whom. It cannot read messages, private notes or private keys. The one exception is an event room, the chat room of an event, which every member can join: the masterPod keeps its key and could read what is written there.
- Of sites a masterPod sees more. It sees who follows which business and who reported which business. It sees who has a personal site and its few lines, who follows which person's site since when and who asked, when each post was written, with how many pictures of which sizes, and each picture of a personal post for the seconds of the picture check. It sees a person's folders with their names, which posts the person moved or deleted, and how far the person has seen the anoBox. It sees who likes which post and who commented under which post and when, on a personal site too, and the words of a comment on a business's site. It cannot read a personal post's words or its stored pictures, nor the words of a comment on a personal site, which the writer's own device encrypts.
- A new anoPod can do little until people who are already in have vouched for it.
- The ledger counts in anos: 210 million, never more. No transaction makes new ones, and a transfer carries no fee. Validators keep the ledger and see every transaction: the two accounts, the amount and the time.
- The anos of a payment on a business's site go from the payer's account to the business's account on the validators' ledger, as every transfer does. The masterPod moves none. It sees, for such a payment, who paid which business, how much, when and what for, asks three validators, picked by chance, whether the payment's transfer is written, and marks the payment complete when all three say so. A plain send between two accounts it still does not see, unless the person puts a note on it in the wallet.
- An account moves anos when two of its three signing key pairs sign. Two of the three are the person's own. A co-signer, a service that an app brings with it, holds the third, and one pair alone moves nothing. The app used at launch asks the co-signer each time. A change so that the person's own two pairs sign without it is planned.
- An account's type sets how anos leave it: at once (spending), after a set time in which the sender can cancel (guarded and vault), or after two attestors have checked that the owner is the sender (assisted).

## A lost passkey

There is no password and no phrase on paper to fall back on. The person gives again the facts about their birth that they gave at setup, and two moderators have to approve the recovery. The secret that opens the anoPod is then rebuilt from shares held by separate keyholders, each released by hand by the banker who runs that keyholder. The anos of the old accounts move to new accounts, and two attestors have to approve each move.

## The Fund, the Guardians and the DAO

Most of the 210 million anos are in the Fund, an account that nobody can sign for. They are not in circulation: their point is to fund future development and progress. By design every payment the anoSphere makes comes out of the Fund. Anos leave it in one way only: as the payments of a fund proposal that the Guardians vote on. A Guardian is someone who has staked anos for that role. A stake goes to the Fund and returns only by such a vote. The DAO is everyone with an anoPod who has staked anos for a vote in it. By design the DAO votes on the payments and the Guardians make the final movement. Today what the DAO accepts is recorded and moves no anos by itself: a Guardian has to write the fund proposal for it by hand.

## Business pods, sites and the anoBox

These are built and running since December 2026.

- A business pod is an anoPod for a business, such as a blogger, a shop or a company. Two moderators approve it. It pays a license in anos into the Fund, by the month: 1 anos for one month today, at a price that the masterPod's record of prices holds. No vote of the DAO sets it.
- What a business pod is for is its site: a page with a few lines about the business and with posts that every anoPod can read and follow. People can like the posts of a site and write comments under them, and a site can reply.
- A person can have a site of their own too. Everybody finds it, and only the followers that the person approved can read its posts.
- The anoBox is where the posts of the sites a person follows arrive, with folders of the person's own and a number on the menu's entry.
- Paying on a business's site: a business makes pay buttons, people pay it with anos on its site, and the business sees who paid, what for and how much. The business receives the whole amount.

## What is planned

- A fee on a payment: a small fee on each Anocoin payment. Paying a business in anos is built, and no fee is taken on such a payment today.
- Anocoin: a stable coin built over anos, for daily spending. It is to stay level with a currency such as the US dollar, backed by anos held in the Fund. It gets a paper of its own when it launches.
- Humans and AI: an account that a person opens for their AI, and an AI bucket in each anoPod for what the person wants their AI to reach.
- More masterPods, run by companies that the DAO chooses and paid by the Fund.
