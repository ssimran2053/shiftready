"""Fill a copy of the Hack2skill 16-slide template with the text of deck-content.md (ticket S2).

Usage (python-pptx is not a project dependency; use a throwaway virtualenv):
    python build-deck.py <template.pptx> <out.pptx>

The template file itself is never modified. Wording lives in deck-content.md; if a
sentence changes there, change it here too and rebuild.
"""
import copy
import re
import sys

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt

FONT = "Arial"
INK = RGBColor(0x33, 0x33, 0x33)
BROWN = RGBColor(0x7B, 0x6A, 0x62)
BEIGE = RGBColor(0xF3, 0xEE, 0xE8)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
RED = RGBColor(0xC0, 0x00, 0x00)
BLUE = RGBColor(0x0B, 0x57, 0xD0)
GREEN_FILL = RGBColor(0xE3, 0xF1, 0xE3)
AMBER_FILL = RGBColor(0xFD, 0xF0, 0xD0)
GREY_FILL = RGBColor(0xEC, 0xEC, 0xEC)
STACK_FILL = RGBColor(0xE6, 0xEE, 0xF7)

LIVE_URL = "https://shiftready-mauve.vercel.app"
HUDDLE = "An educator can draft a huddle from an Alert with a Claude model, then edit and approve it."
SYNTHETIC = "The patient charts, seeded learner records and incident reports are synthetic."

LEFT = 0.3
WIDTH = 9.4
TOP1 = 1.24  # content top under a one-line heading
TOP2 = 1.44  # content top under a two-line heading

TOKEN = re.compile(r"(\*\*.+?\*\*|\[\[.+?\]\]|<<.+?>>)")


def add_runs(par, text, size, bold=False, color=INK):
    """Inline markup: **bold**, [[needs confirmation]] (red, bold), <<url>> (link)."""
    for part in TOKEN.split(text):
        if not part:
            continue
        run = par.add_run()
        run.font.name = FONT
        run.font.size = Pt(size)
        run.font.bold = bold
        run.font.color.rgb = color
        if part.startswith("**"):
            run.text = part[2:-2]
            run.font.bold = True
        elif part.startswith("[["):
            run.text = "[" + part[2:-2] + "]"
            run.font.bold = True
            run.font.color.rgb = RED
        elif part.startswith("<<"):
            run.text = part[2:-2]
            run.hyperlink.address = part[2:-2]
            run.font.color.rgb = BLUE
            run.font.underline = True
        else:
            run.text = part


def fill_frame(tf, lines, size, color=INK, space_after=3, align=None):
    """lines: str, or (str, opts). A line starting with '- ' becomes a bullet."""
    tf.word_wrap = True
    first = True
    for line in lines:
        opts = {}
        if isinstance(line, tuple):
            line, opts = line
        par = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        par.space_after = Pt(opts.get("after", space_after))
        par.font.size = Pt(opts.get("size", size))
        if align:
            par.alignment = align
        text = line
        if line.startswith("- "):
            text = "• " + line[2:]
            ppr = par._p.get_or_add_pPr()
            ppr.set("marL", "137160")
            ppr.set("indent", "-137160")
        add_runs(par, text, opts.get("size", size), opts.get("bold", False), opts.get("color", color))


def textbox(slide, top, lines, size, left=LEFT, width=WIDTH, height=0.4, **kw):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = box.text_frame
    tf.margin_left = tf.margin_right = Inches(0.05)
    tf.margin_top = tf.margin_bottom = Inches(0.02)
    fill_frame(tf, lines, size, **kw)
    return box


def table(slide, top, widths, rows, size, left=LEFT, row_h=0.2, header=True):
    frame = slide.shapes.add_table(len(rows), len(widths), Inches(left), Inches(top), Inches(sum(widths)), Inches(row_h * len(rows)))
    tbl = frame.table
    tbl.horz_banding = False
    tbl.first_row = header
    for i, w in enumerate(widths):
        tbl.columns[i].width = Inches(w)
    for r, row in enumerate(rows):
        tbl.rows[r].height = Inches(row_h)
        for c, text in enumerate(row):
            cell = tbl.cell(r, c)
            cell.margin_left = cell.margin_right = Inches(0.05)
            cell.margin_top = cell.margin_bottom = Inches(0.025)
            cell.vertical_anchor = MSO_ANCHOR.TOP
            cell.fill.solid()
            is_head = header and r == 0
            cell.fill.fore_color.rgb = BROWN if is_head else (BEIGE if r % 2 == 0 else WHITE)
            fill_frame(cell.text_frame, [text], size, color=WHITE if is_head else INK, space_after=0)
            if is_head:
                for run in cell.text_frame.paragraphs[0].runs:
                    run.font.bold = True
    return frame


def box(slide, left, top, width, height, lines, fill, size=7.5, dashed=False):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(left), Inches(top), Inches(width), Inches(height))
    shape.adjustments[0] = 0.08
    shape.fill.solid()
    shape.fill.fore_color.rgb = fill
    shape.line.color.rgb = BROWN
    shape.line.width = Pt(0.75)
    if dashed:
        ln = shape.line._get_or_add_ln()
        dash = ln.makeelement(qn("a:prstDash"), {"val": "dash"})
        ln.append(dash)
    shape.shadow.inherit = False
    tf = shape.text_frame
    tf.margin_left = tf.margin_right = Inches(0.05)
    tf.margin_top = tf.margin_bottom = Inches(0.03)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    fill_frame(tf, lines, size, space_after=0, align=PP_ALIGN.CENTER)
    return shape


def arrow(slide, x1, y1, x2, y2):
    line = slide.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    line.line.color.rgb = BROWN
    line.line.width = Pt(1.25)
    ln = line.line._get_or_add_ln()
    ln.append(ln.makeelement(qn("a:tailEnd"), {"type": "triangle"}))
    return line


def append_like(par, text, red=False):
    """Add a run to a template paragraph, copying the first run's look."""
    src = par.runs[0]
    run = par.add_run()
    run.text = text
    rpr = copy.deepcopy(src._r.get_or_add_rPr())
    run._r.remove(run._r.get_or_add_rPr())
    run._r.insert(0, rpr)
    run.font.bold = False
    if red:
        run.font.bold = True
        run.font.color.rgb = RED


def build(template, out):
    prs = Presentation(template)
    s = list(prs.slides)
    assert len(s) == 16, len(s)

    # Slide 1
    pars = s[0].shapes[2].text_frame.paragraphs
    append_like(pars[0], "ShiftReady")
    append_like(pars[1], "1")
    append_like(pars[2], "Challenge 06: Population and Workforce Health Early Warning")
    textbox(s[0], 4.72, [
        "**ShiftReady: an early warning for hospital workforce readiness.** Prototype.",
        SYNTHETIC + " Clinical content is not clinically reviewed.",
    ], 10, left=0.48, width=9.0)

    # Slide 2
    tbl = s[1].shapes[3].table
    row = ["1", "Simranpal Singh", "United States", "Computer science student; sole developer", "Independent", "24"]
    for c, text in enumerate(row):
        if c == 0:
            continue
        cell = tbl.cell(1, c)
        fill_frame(cell.text_frame, [text], 10, space_after=0)
    textbox(s[1], 4.75, ["Solo team. Rows 2 to 5 are left empty."], 9)

    # Slide 3 (the two paragraphs are the counted text of deck-content.md)
    textbox(s[2], TOP2 + 0.1, [
        ("ShiftReady is a solo project by a computer science student. I built and tested ShiftReady with AI coding assistance and deployed the guest demo. The work, all from November 2026, covers a Next.js and TypeScript web app, a Postgres database, an explainable early warning rule, a back-test harness, a scoring pipeline that pairs a Claude model with checks run by code, and guest access for judges. The repository has 1,416 automated tests, all passing locally on November 19 (measured).", {"after": 10}),
        "I am not a clinician, and no clinician has reviewed the content. Clinical content is labeled \"Not clinically reviewed\". " + SYNTHETIC + " The first step on the path to a pilot is review by qualified nursing educators and clinicians.",
    ], 12.5, left=0.4, width=9.2)

    # Slide 4: diagram
    d = s[3]
    before4 = len(d.shapes)
    textbox(d, 1.2, ["**Early warning loop**"], 8.5, width=3)
    box(d, 0.3, 1.42, 2.15, 0.52, ["**Signal A:** practice misses on critical cues", "Demo: seeded synthetic attempts, unit 4-West"], GREEN_FILL)
    box(d, 0.3, 2.0, 2.15, 0.52, ["**Signal B:** synthetic incident reports", "This week against an eight-week baseline"], GREEN_FILL)
    box(d, 2.75, 1.42, 2.35, 1.1, ["**Unit Early Warning rule uew-1.0**", "Plain code, locked thresholds", "One signal: Watch", "Two signals in one cue family within 7 days: Alert", "Groups under 10 are not shown"], GREEN_FILL)
    box(d, 5.4, 1.42, 2.0, 1.1, ["**Educator dashboard and evidence page**", "Signals, weeks, baseline, threshold, recommended action, responsible role"], GREEN_FILL)
    box(d, 7.7, 1.42, 2.0, 1.1, ["**Huddle (Partial)**", HUDDLE], AMBER_FILL)
    arrow(d, 2.45, 1.68, 2.75, 1.8)
    arrow(d, 2.45, 2.26, 2.75, 2.14)
    arrow(d, 5.1, 1.97, 5.4, 1.97)
    arrow(d, 7.4, 1.97, 7.7, 1.97)

    textbox(d, 2.6, ["**Practice path**"], 8.5, width=3)
    box(d, 0.3, 2.82, 2.0, 0.78, ["**Synthetic Bed 12 chart**", "Hand-built synthetic FHIR R4 bundle"], GREEN_FILL)
    box(d, 2.6, 2.82, 1.8, 0.78, ["**Typed hand-off**", "Start, submit, lock"], GREEN_FILL)
    box(d, 4.7, 2.82, 3.0, 0.78, ["**Scoring (Partial)**", "A Claude model reads the hand-off. Code then checks every quote against the learner's text, sets confidence tiers and applies dependency rules. On for guests, within a daily budget"], AMBER_FILL)
    box(d, 8.0, 2.82, 1.7, 0.78, ["**Results page (Partial)**", "Counts, never a grade"], AMBER_FILL)
    arrow(d, 2.3, 3.21, 2.6, 3.21)
    arrow(d, 4.4, 3.21, 4.7, 3.21)
    arrow(d, 7.7, 3.21, 8.0, 3.21)

    textbox(d, 3.68, ["**Stack**"], 8.5, width=3)
    box(d, 0.3, 3.9, 1.1, 0.78, ["**Browser**"], STACK_FILL)
    box(d, 1.7, 3.9, 3.3, 0.78, ["**Next.js 16 and TypeScript on Vercel**", "Protected pages and APIs check the guest or demo account session, role, unit and ownership on the server"], STACK_FILL)
    box(d, 5.3, 3.9, 1.6, 0.78, ["**Postgres on Supabase**"], STACK_FILL)
    box(d, 7.2, 3.9, 2.5, 0.78, ["**Anthropic API**", "Called from the server only. Each model call writes an audit row. A kill switch and a budget gate sit in front of it"], STACK_FILL)
    arrow(d, 1.4, 4.29, 1.7, 4.29)
    arrow(d, 5.0, 4.29, 5.3, 4.29)
    arrow(d, 6.9, 4.29, 7.2, 4.29)

    box(d, 6.05, 1.17, 0.75, 0.19, ["Built"], GREEN_FILL, size=7)
    box(d, 6.85, 1.17, 0.75, 0.19, ["Partial"], AMBER_FILL, size=7)
    box(d, 7.65, 1.17, 0.75, 0.19, ["Planned"], GREY_FILL, size=7, dashed=True)
    box(d, 8.45, 1.17, 1.25, 0.19, ["Hosting and services"], STACK_FILL, size=7)
    textbox(d, 4.78, ["A guest's own hand-off does not feed the demo Alert. The Alert is computed from seeded synthetic data at a fixed demo date."], 8.5)

    for shape in list(d.shapes)[before4:]:
        shape.top = shape.top + Inches(0.17)

    # Slide 5
    textbox(s[4], TOP1 + 0.1, [
        ("**Users**", {"size": 12}),
        "- **Primary:** the unit nurse educator, who needs one explainable signal and not more alerts.",
        "- **Learners:** new nurses and senior nursing students.",
        ("- **Later buyer:** hospital nursing education and quality leaders.", {"after": 12}),
        ("**Intended outcome (design intent, not measured)**", {"size": 12}),
        "- The educator sees a unit-wide readiness gap while it is still a practice pattern, with the reason shown.",
        "- The learner gets specific feedback as counts of key items, never a grade.",
        ("- Nobody is singled out: the educator views are unit-level, groups under 10 are not shown, and the views are not for employment, evaluation or disciplinary use.", {"after": 12}),
        "No formal user study or clinical evaluation has been conducted.",
    ], 11, left=0.4, width=9.2)

    # Slide 6
    table(s[5], TOP1 + 0.05, [2.6, 1.3, 3.0, 2.5], [
        ["Measure", "Target", "Where it stands", "Label"],
        ["Sensitivity of the Alert", "At least 80%", "**33%** (range 20% to 60%): **missed**", "Synthetic back-test result, 10-seed mean"],
        ["Positive predictive value", "At least 60%", "**25%**: **missed**", "Synthetic back-test result, 10-seed mean"],
        ["False Alerts per 26 control unit-weeks", "At most 1", "**0.07**: **met**", "Synthetic back-test result, 10-seed mean"],
        ["Scoring reply time", "Within 20 s", "9.46 s local; about 10 s on the live site (stored timestamps); no run with a retry was observed", "One local and one hosted observation"],
    ], 9.5, row_h=0.3)
    textbox(s[5], 3.05, [
        "**Why early warnings were missed:** In 56 of 67 missed units, at most one of the two required signals crossed threshold before the event.",
        ("**Why PPV was low:** Of 96 false Alert episodes, 53 were first Alerts for the correct problem that arrived in the event week or later. Both counts are pooled over the same 10 seeds.", {"after": 6}),
        ("The back-test generator and the alert rule share assumptions. This tests the logic, not real-world prediction.", {"after": 9}),
        ("**Next measures (Planned; no data yet, and no targets set)**", {"size": 10.5}),
        "- Agreement between the scoring and a written answer key.",
        "- Usability feedback from nursing educators and students.",
        "- Clinical review of the scenario content by qualified reviewers.",
        "- In a pilot: the rule's lead time and false-Alert rate on a real unit's training and incident data.",
    ], 10)

    # Slide 7
    textbox(s[6], TOP2 + 0.05, [
        ("**Published figure (not produced by this project)**", {"size": 11}),
        "In site-specific 2020 year-to-date assessment data on 1,222 newly graduated nurses, 9% were rated in the acceptable range for a novice nurse.",
        ("Source: Kavanagh, J. M., and Sharpnack, P. A. (2021). Crisis in Competency: A Defining Moment in Nursing Education. OJIN: The Online Journal of Issues in Nursing, 26(1), Manuscript 2, Table 1. doi:10.3912/OJIN.Vol26No01Man02", {"size": 8.5, "after": 10}),
        ("**This project's own testing**", {"size": 11}),
        "- **Synthetic back-test results, 10-seed mean:** sensitivity 33%, positive predictive value 25%, 0.07 false Alerts per 26 control unit-weeks. Two of three targets are missed (slide 6).",
        "- **One local observation of live scoring** (Nov 18, local build): 8 of 11 key items covered, 0 partly covered, 1 missed, 2 not counted, 0 held; 1 critical item missed.",
        "- **One hosted observation of live scoring** (Nov 18, live site): 6 of 11 key items covered, 3 partly covered, 0 missed, 0 not counted, 2 held; 0 critical items missed.",
        "- 1,416 automated tests, all passing locally on Nov 19 (measured).",
        ("- The live site was checked on Nov 18 through both guest buttons.", {"after": 10}),
        "**Not done:** no formal user study or clinical evaluation has been conducted, and nothing was tested in a hospital.",
    ], 10, left=0.4, width=9.2)

    # Slide 8
    own = "Simranpal Singh"
    table(s[7], TOP2 + 0.04, [1.35, 2.3, 1.2, 1.3, 1.5, 1.75], [
        ["Source", "Type", "Owner", "Sensitivity", "Permission", "Personal data"],
        ["Bed 12 patient chart", "Hand-built synthetic FHIR R4 bundle", own, "None: no real person", "Written for this prototype", "No"],
        ["Practice learners and attempts", "Seeded synthetic rows", own, "None: no real person", "Generated by the project's seed script", "No"],
        ["Unit incident reports", "Synthetic, from a generator with a fixed seed", own, "None: no real event", "Generated by the project", "No"],
        ["Back-test timelines", "Simulated", own, "None", "Generated by the project", "No"],
        ["Scenario and scoring key", "Written for this prototype; not clinically reviewed", own, "None", "Written for this prototype", "No"],
        ["Guest visitor data", "What the app stores for a visitor: a temporary guest profile or a demo account (a username and a salted password hash), a keyed hash of the network address, and any hand-off text the visitor submits", "Typed by the visitor; stored in the project's database", "Free text from a real person; not classified", "The visitor accepts a notice first, which says not to enter real information", "Guest sign-in does not ask for a name or email. A demo account asks for a made-up username. Visitors are asked to leave identifying details out of their hand-off."],
    ], 8.5, row_h=0.2)
    textbox(s[7], 3.98, [
        "- " + SYNTHETIC + " No real patient record, hospital document or electronic health record connection is used.",
        "- A guest session lasts seven days. After that the guest profile, the address hash and the guest's attempts and feedback are eligible for deletion; deletion is not immediate. A demo account is treated the same way 60 days after its last sign-in.",
        "- Usage and audit records of AI scoring are kept after guest cleanup, and audit records can contain excerpts of a submitted hand-off.",
        "- A hand-off submitted on the public site is stored and sent to Anthropic's Claude API for scoring. Do not enter real patient information.",
        "- Provider retention terms are open until verified. No retention claim is made.",
    ], 9, space_after=1.5)

    # Slide 9
    table(s[8], TOP2 + 0.06, [1.2, 4.6, 3.6], [
        ["Area", "Safeguard in the build", "Limit that remains"],
        ["Privacy", "The educator dashboard shows unit-level views only; groups under 10 not shown; percentages rounded; synthetic data; a notice before use", "A visitor could still type real information; this cannot be fully prevented"],
        ["Security", "Model key on the server only; signed guest cookies and server-side demo account sessions; role, unit and ownership checked on protected pages and APIs; rate limits; a kill switch and budget gate for model calls", "No row-level security, verified email or Google sign-in in this build (Planned)"],
        ["Bias", "None measured", "Fairness is not measured. Synthetic data cannot show it"],
        ["Explainability", "Each Alert shows its signals, weeks, baseline, threshold and rule version. Code checks the model's evidence against the hand-off. The results page displays excerpts taken from the learner's submitted text", "The Alert banner identifies the cue family. The evidence page names each contributing cue and shows its dependency when applicable."],
        ["Misuse", "Training-only labels on every screen; \"not for employment, evaluation, or disciplinary use\"; no bedside mode", "Users may ignore labels"],
        ["Human oversight", HUDDLE, "The review queue covers seeded synthetic items only; a learner's held items stay held. No clinical review yet"],
        ["Failure modes", "A missing or stale incident feed caps the level at Watch. A model reply that fails its checks is retried once, then no result is shown", "In the synthetic back-test the rule is quiet but often late (sensitivity 33%). The live retry and an injected-instruction text were not run"],
    ], 9.5, row_h=0.32)

    # Slide 10
    textbox(s[9], TOP2 + 0.15, [
        ("**None.**", {"size": 14}),
        "ShiftReady runs in a web browser. It uses no wearable, sensor or connected device.",
    ], 12, left=0.4)

    # Slide 11
    textbox(s[10], TOP2, [
        ("**Live site:** <<" + LIVE_URL + ">>", {"size": 12, "after": 4}),
        "**Continue as a guest for immediate access, or create a demo account to return to your saved work.** The sign-in page has two guest buttons and a demo account form. Each shows a short notice first; choose \"I understand, continue\". Both guest buttons can be used in the same browser.",
    ], 9.5)
    table(s[10], 2.22, [2.3, 7.1], [
        ["Button", "What you can do today"],
        ["**Continue as Guest — Educator**", "See the dashboard for synthetic unit 4-West at a fixed demo date: an Alert for recognizing deterioration (about 75% of learners missed a critical cue; 4 incident reports against a threshold of 2.875; seeded synthetic data), a Watch for fall safety, and a card for a second unit, 3 North. 3 North's results are suppressed because the group is too small. Choose \"Review evidence and draft huddle\" to see both signals, the eight baseline weeks and the threshold, and to draft a private huddle. The dashboard is read-only. Choose \"Review queue\" to confirm a seeded synthetic item or override it with a note."],
        ["**Continue as Guest — Learner**", "Open \"Bed 12: Patient hand-off\", read the synthetic chart, choose \"Start hand-off\", type a hand-off and submit it. It is saved, locked and scored: the page shows counts and a link to item feedback. If the daily budget is used up, the page says \"Scoring is paused for this demo.\" and the hand-off is still saved."],
    ], 9, row_h=0.3)
    textbox(s[10], 4.12, [
        ("**Public AI scoring is on, within a small daily budget.** A scored hand-off opens a results page with counts, the learner's own quotes and model comments. Model comments are not clinically reviewed.", {"after": 4}),
        "- A guest session lasts seven days. A guest can start five new hand-offs per hour. A demo account is not verified, has no password recovery and expires 60 days after the last sign-in.",
        "- The patient and unit data shown are synthetic. Please do not type real patient information.",
    ], 9.5, space_after=1.5)

    # Slide 12
    textbox(s[11], TOP2, [
        ("**Steps (each depends on the one before; no dates are committed)**", {"size": 10.5}),
        "1. Usability feedback from nursing students and educators.",
        "2. Clinical review of the scenario content by qualified reviewers.",
        "3. An evaluation in a nursing program or residency.",
        ("4. A paid pilot on one hospital unit.", {"after": 9}),
        "- **Stakeholders:** unit nurse educators; nursing education and quality leaders; hospital privacy, security and IT teams.",
        "- **Integration:** none today. Import of a real incident feed and SMART on FHIR are Planned.",
        "- **Regulatory needs:** ShiftReady is a training tool on synthetic charts and is not for clinical decisions. A hospital would still review learner data, security and contracts. Accounts and row-level security come before any pilot on a hospital unit.",
        "- **Sustainability:** not established. No pricing has been tested, and there is no evidence yet of an effect on outcomes.",
        "- **Ask:** introductions to nursing educators and clinicians who can review this work.",
    ], 10, left=0.4, width=9.2)

    # Slide 13
    textbox(s[12], TOP2 - 0.02, [
        "**Declaration**",
        "\"ShiftReady's concept, specifications and documentation were created by Simranpal Singh before and during this challenge. The software was developed from November 2026; the first commit is dated November 9, 2026. It uses third-party open-source components and a commercial API under their own licenses. The patient charts, seeded learner records and incident reports are synthetic. No hospital, university or employer data was used.\"",
    ], 8.5, space_after=2)
    table(s[12], 2.22, [3.7, 5.7], [
        ["Item", "Owner or license"],
        ["ShiftReady code, prompts, scenario and scoring key", "Simranpal Singh"],
        ["Next.js, React, zod", "MIT license"],
        ["postgres (database client)", "The Unlicense"],
        ["@anthropic-ai/sdk", "Apache-2.0 license"],
        ["Claude models (Anthropic API)", "Commercial API terms"],
        ["Vercel, Supabase, GitHub", "Hosting services under their terms"],
        ["Open-source licenses above", "As declared by the installed packages (pnpm licenses list --prod, Nov 18)"],
        ["Visual styling", "First pass made with Figma Make, then reviewed and edited"],
        ["AI assistance", "Specifications and code were written with AI assistance (Claude; early drafts also with Gemini)"],
        ["FHIR R4, LOINC codes, the NCJMM and AACN frameworks", "Used as references and identifiers. No endorsement is implied"],
    ], 8, row_h=0.2)
    textbox(s[12], 4.6, ["**Restrictions:** none known. No code from an earlier project is reused."], 8.5)

    # Slide 14
    textbox(s[13], TOP2 + 0.15, [
        "\"None. I have no relationship with the organizers, partners or judges of this challenge.\"",
    ], 12, left=0.4)

    # Slide 15: the template puts its label near the bottom; it moves to the heading position.
    label = s[14].shapes[1]
    label.top = s[13].shapes[1].top
    append_like(label.text_frame.paragraphs[0], ": what runs today")
    table(s[14], TOP1, [3.5, 2.9, 3.0], [
        ["Built", "Partial", "Planned"],
        ["Unit Early Warning rule, with groups under 10 not shown", "Hand-off scoring with a Claude model", "Voice escalation call"],
        ["Educator dashboard and evidence page", "Results page", "Policy Q&A"],
        ["Synthetic back-test", "Educator review queue (seeded synthetic items)", "More patients; SMART on FHIR"],
        ["Synthetic Bed 12 chart", "Huddle draft and approval (private for guests)", ""],
        ["Typed hand-off: start, submit, lock", "", ""],
        ["Guest access for judges", "", ""],
    ], 8.5, row_h=0.21)
    textbox(s[14], 2.86, [
        "Partial means, for scoring and results: two live results (one local and one hosted observation), the rest verified on test rows; the live retry was not run. For the review queue: seeded synthetic items only. For the huddle: one measured local generation; a guest's huddle is private. Clinical review of content: not done.",
        ("**Synthetic back-test results (10 seeds)**", {"size": 10}),
    ], 8.5)
    table(s[14], 3.42, [1.6, 2.7, 2.4, 2.7], [
        ["", "Sensitivity", "Positive predictive value", "False Alerts per 26 control unit-weeks"],
        ["10-seed mean", "**33%** (range 20% to 60%)", "**25%**", "**0.07**"],
        ["Target", "At least 80%", "At least 60%", "At most 1"],
        ["Result", "Missed", "Missed", "Met"],
    ], 8.5, row_h=0.21)
    textbox(s[14], 4.42, ["The generator and the alert rule share assumptions. This tests the logic, not real-world prediction."], 8.5)

    prs.save(out)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
