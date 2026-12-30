---
title: A new storage bucket in production must also be added to the access key the API uses
author: Yahia
date: 2026-12-24
branch: main
cost: { minutes: 5, tokens: 146037 }
id: l-f10c62a8
scope: repo
status: active
src: agent
---

## Decided
- Production file storage is Cloudflare R2. The API's key is limited to named buckets, so creating a bucket is not enough: the key has to be given that bucket too. Adding it to the existing key fixed logo uploads (confirmed by the owner).
- In the code: the refusal is a 500 on `PUT /api/companies/:slug/logo` with `AccessDenied` (403) from `putPublicObject`. Buckets are `farraza` (private) and `farraza-public` (logos). The key needs Object Read & Write on both (Cloudflare dashboard, R2 API tokens).

## Tried and ruled out
- A missing bucket or a code bug: the public bucket already existed with public access on when the upload failed.

## Watch out
- The API boots fine with a key that cannot write the bucket; boot only checks that the settings are present, so this shows up on the first upload.
- In the code: with R2, `S3_PUBLIC_URL` is the bucket's public address with no bucket name on the end, unlike the local RustFS value. An `r2.dev` address is rate-limited; move to a custom domain before real traffic.
- Neon holds only the database here; its `uploads` bucket is not where files go.
