# Supervisor walkthrough

Allow about seven minutes. Start on [the hosted presentation](https://accountio-lms-presentation.vercel.app). Before the meeting prepare the separate [local rehearsal](PRESENTATION_READINESS.md). Keep credentials, browser autofill, private files and other accounts off the projector. Each role needs a separate browser context.

## Hosted opening

| Screen and role | Action and expected result | Explain | Recovery |
| --- | --- | --- | --- |
| Home, visitor | Show the course and institution sections, then open Sign In. Five role choices appear. | A role selection is checked against an authenticated account. | If unavailable, show the prepared local app and disclose the switch. |
| Super Admin, Dashboard → Organizations | Sign in privately, refresh, open the approved organization. Review authorized users without editing. | Supabase keeps the identity and institution between visits. | If sign-in fails, verify the public URL in a private window. Do not reinvite the owner. |
| Super Admin, Access & Permissions and Policies | Show controls only where available. An empty target list is valid with only an owner. | The protected owner can change scoped academic rules for other approved users. | Show the local permission history when there are no eligible hosted users. |

## Five-role demonstration

Say “These are separate practice accounts on this laptop. They use real Supabase services, with synthetic teaching records.” The Present command completes the exercise and leaves the resulting records open. Use the printed batch label. The steps below describe that sequence and a manual repeat with a fresh approved class. Do not reuse a completed attempt or a closed attendance QR.

| Screen and role | Action and expected result | Explain | Recovery |
| --- | --- | --- | --- |
| Admin, Courses → Curriculum → Batches | Open Artificial Intelligence and Machine Learning, eight first-month lessons, assigned instructor and active enrollment. | One course, a scheduled class and a roster control access. | Match the latest batch label. |
| Coordinator, Approvals and Students | Inspect the approved learner and starting roster. | Institution scope follows the enrollment. | Switch to the practice coordinator and verify the batch. |
| Teacher, Assignments and Quizzes | Show the message filter assignment, starter file, rubric and mandatory quiz. For a new run publish both against the first lecture. | One Python script is assessed against explicit criteria. | Use the [instructor pack](../curriculum/ai-ml/README.md). Never show the answer key. |
| Teacher, Classes & Attendance | Start a current scheduled workshop. Display the rotating QR. | Only an authorized instructor can run the session. | If already closed, show its saved attendance count. |
| Student, Attendance | On a phone with an authorized HTTPS account, allow camera use and scan. Teacher sees one check-in. | The local check verified token processing and duplicate denial. A physical scan is pending. | With only loopback access, review the stored local attendance. A phone cannot access the laptop via its own localhost. |
| Student, Learning Path | In a fresh run open lesson one, show lesson two locked, download the resource and mark the first activity complete. | Prerequisites are enforced on the server. | For the completed batch show the unlocked result and explain the earlier check. |
| Student, Assignments | Save the script as a draft and submit. Inspect its version. | An actual private file accompanies the submission. | Keep the file under the 1 MiB exercise limit and use .py. |
| Teacher, Assignments & Grading | Open the matching submission, inspect the file safely and publish rubric scores and feedback. | The student and teacher have different access to the same work. | Check batch and version. Do not execute submitted code. |
| Student, Quizzes → Learning Path | Pass the published quiz. Refresh and open A reproducible Python workspace. | Completion, submission and passing the quiz change access to the next lesson. | Check the displayed lock reasons and the current policy. |
| Coordinator, Reports | Filter progress to the matching course and download XLSX. Show the learner, batch and completed lecture. | The local test compared the exported row to this student's record. | Refresh course filters and select the latest batch. Do not export unrelated records. |

Close by distinguishing the live site from the local five-role rehearsal. Discuss the two later applied research projects as curriculum plans. Skip AI inference, official issuance and unverified research workflows. Sign out of every context.
