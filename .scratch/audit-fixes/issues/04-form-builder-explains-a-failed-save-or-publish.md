# 04: The form builder explains a failed save or publish

**What to build:** When saving or publishing a form fails, the recruiter's questions stay on screen and a message says why. A refused publish shows a toast with the text of the API's error list, which names the Screening rule or question. Findings A-26 and A-27 (form builder). Spec stories 12, 17, 20.

The save inside Publish rebuilds the builder, so an error held by the builder is lost. The toast lives outside it and survives. Errors are still put on the questions when the builder is still there.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Every refused or failed publish shows a toast with its reason
- [ ] Removing a question that a Screening rule uses, then publishing without saving first, shows a toast that names the rule
- [ ] Errors still appear on the questions when the builder was not rebuilt
- [ ] A save or publish whose call fails keeps the questions, and saving again works
- [ ] Framework signals are rethrown first; a session that has ended leads to sign-in
- [ ] A Job whose form was never published can still publish its default form
- [ ] Browser check of the cases above, with the API stopped and with the browser offline; results recorded below
