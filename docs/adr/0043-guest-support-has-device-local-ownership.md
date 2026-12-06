# Guest Support Cases have device-local ownership

Status: Accepted. Consuming applications require the generated schema rollout described in [Guest Support rollout](../guest-support-rollout.md).

External products such as No Spoilers may use Support without authenticating their
customers as local Users. A Support Case belongs to either a signed-in User or a
Guest support requester. This extends the guest-support deferral in
[ADR-0039](0039-support-cases-are-user-owned.md); its private-case and platform-staff
boundaries still apply.

Guest access uses a private support token retained in the originating browser or
app installation. History is device-local: a matching email or supplied external
user ID neither links requesters nor grants access to another conversation. Email
and other supplied identity details are unverified contact/context information.
Guest support does not require a local User account or authentication against the
external product. Cross-device linking and recovery are outside this scope.

We accept separate web/mobile histories to avoid adding account federation or
email verification to this integration. The Case's product context selects the
appropriate documentation; it does not establish requester identity or transcript
access. Guest handling must preserve private transcripts and staff-only notes.
