# Friends and family trying Life Planning (from Dec 9, 2026)

Marcelo sends the live link to friends and family so they can try the whole Life Planning path (the three circles, the final assessment and, from v2.12, "Your plan") and tell him what worked. **From Dec 13 it is framed as a career check for people who are recruiting or deciding their next step** (Luiza's advice): a first pilot with Haas students who are recruiting now. This file is the setup, the message to send, and how to review what comes back.

## The link

https://mdelgadoi-svg.github.io/personal-io/

It opens on Life Planning. It works for everyone once the version is merged into `main` (GitHub Pages publishes from `main`). Nothing to install and no account in the app. On a phone it can be added to the home screen (Chrome: menu, Add to home screen; Safari: Share, Add to Home Screen).

## What a tester needs

- A phone or a computer with a normal browser (Chrome, Safari, Edge). Better to open the link in the browser itself, not inside WhatsApp or Instagram.
- An AI chat they already use: ChatGPT, Claude or Gemini (a free plan works). Three steps copy a prompt to it and paste its answer back.
- Their CV as a PDF, Word or text file, if they have one (optional), and their LinkedIn saved as PDF (optional; v2.11).
- About an hour for the three circles, plus about 10 minutes for the plan, in as many sittings as they like, on the same device and the same browser.

## Where their information is kept

- Only in their own browser, on that device (`localStorage`). There is no server: it never reaches Marcelo, his Google Drive, or anyone else. He cannot see their answers unless they send them.
- Their CV is read on their own device and kept only there (never synced, never sent to me) until they remove it. Its text goes only into the prompt they copy to their own AI chat, under their own account.
- It is lost if they clear the browser's data, use a private or incognito window, or change browser or device. On an iPhone, Safari can clear a site's data after about 7 days without opening it: finish within a week, or add it to the home screen.
- What comes back to Marcelo is only what they choose to send: the text from "Share my assessment" and their answers to the three questions below.
- **Never put a tester's answers in this repository: it is public.** Keep them in his own Drive or a private document.

## The message to send

English:

> Hi! I'm building a small app that helps people find their direction: what you do well, where you want to go, and what the market needs now. Could you try it and tell me what you think?
>
> https://mdelgadoi-svg.github.io/personal-io/
>
> Start in Life Planning with circle 1. It takes about an hour and you can stop and come back (same phone or computer, same browser). You will need an AI chat you already use (ChatGPT, Claude or Gemini) and your CV as a PDF or Word file if you have one. Your answers and your CV stay in your browser: I can't see them.
>
> When you finish, tap "Share my assessment" and send it to me if you're comfortable, with three short answers:
> 1. Where did you get stuck or confused?
> 2. Did the assessment feel true and useful? What was off?
> 3. Would you use it again, or recommend it? Why?

Spanish:

> ¡Hola! Estoy construyendo una app que ayuda a encontrar tu dirección: en qué eres bueno, a dónde quieres llegar y qué necesita el mercado hoy. ¿La puedes probar y decirme qué te parece?
>
> https://mdelgadoi-svg.github.io/personal-io/
>
> Empieza en Life Planning, con el círculo 1. Toma más o menos una hora y puedes parar y volver (mismo celular o computadora, mismo navegador). La app está en inglés, pero puedes hablar con tu IA en español. Necesitas un chat de IA que ya uses (ChatGPT, Claude o Gemini) y tu CV en PDF o Word si tienes uno. Tus respuestas y tu CV se quedan en tu navegador: yo no los veo.
>
> Cuando termines, toca "Share my assessment" y mándamelo si te sientes cómodo, con tres respuestas cortas:
> 1. ¿Dónde te trabaste o te confundiste?
> 2. ¿El resultado se sintió cierto y útil? ¿Qué no cuadró?
> 3. ¿Lo usarías otra vez o lo recomendarías? ¿Por qué?

## The message for Haas students (v2.12, the recruiting pilot)

> Hi! I'm testing a small tool for the recruiting season. It reads what you do well (a questionnaire, plus your CV), asks where you want to go, and gives you a plan: which paths to try, what to do now and what to drop, who to reach out to and why they would answer, and which lines of your CV to change. It uses an AI chat you already have (ChatGPT, Claude or Gemini), and your answers and your CV stay in your browser.
>
> https://mdelgadoi-svg.github.io/personal-io/
>
> Start in Life Planning, circle 1. You can get to "Your plan" as soon as the questionnaire is done, even before you know your goal. Could you try it this week and tell me: did the plan tell you something you did not already know, and would you act on it?

Questions to ask them back: did the reach messages feel true (nothing about you that is not real)? Did the CV lines use only what is true? Which part did you skip?

## How to review what comes back

1. Collect each reply (the shared assessment and the three answers) in one private document, one section per person, with their first name or an initial.
2. Open a session and paste the replies in, with: "Review the tester feedback (see TESTERS.md)".
3. The review groups what came back: where people got stuck (which circle, which step), whether the assessment felt true, what the AI got wrong or left out, and what to change first. Every suggested change goes through the working agreement in `CLAUDE.md` (smallest version first, his decision).

Things worth watching in the replies (from v2.12 also: whether "Your plan" changed what they did that week, whether a message or a CV line said something that was not true, and whether the "market read is N weeks old" note brought them back): the 150-word minimum for the stories about the future, how long the interview with their AI took, answers their AI sent in another format (the paste box turned them down), and whether "Where to apply" and "What to change in your CV" felt concrete.
