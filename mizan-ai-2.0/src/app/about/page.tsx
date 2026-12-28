"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale } from "@/lib/i18n/LocaleContext";
import { MizanLogo } from "@/components/MizanLogo";
import { ReportIssueModal } from "@/components/ReportIssueModal";
import type { SubmissionType } from "@/lib/monitoring/user-reports";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Database,
  Sparkles,
  Scale,
  HeartHandshake,
  MessageSquareHeart,
  Flag,
  Globe,
} from "lucide-react";

export default function AboutMizanakPage() {
  const { isRtl, toggleLocale } = useLocale();
  const [supportModal, setSupportModal] = useState<{ open: boolean; mode: SubmissionType }>({
    open: false,
    mode: "feedback",
  });

  const philosophyPoints = isRtl
    ? [
        "ثقافة الطعام والتراث الغذائي يستحقان التوثيق والعناية.",
        "الوجبات التقليدية تستحق تمثيلاً غذائياً دقيقاً ومنظّماً.",
        "المعلومة الغذائية يجب أن تكون واضحة ومفهومة ومتاحة للجميع.",
        "الذكاء الاصطناعي يجب أن يساعد الناس استناداً إلى بيانات ومراجع موثوقة، لا إجابات مختلقة.",
        "التكنولوجيا يجب أن تجعل القرارات الصحية أسهل وأبسط، لا أكثر تعقيداً.",
      ]
    : [
        "Food culture deserves to be documented and preserved.",
        "Traditional meals deserve accurate, structured nutritional representation.",
        "Nutrition information should be clear, understandable, and accessible.",
        "Artificial intelligence should assist people with evidence-based data, not fabricated answers.",
        "Technology should make healthy everyday decisions easier, not more complicated.",
      ];

  const dataTransparencyLevels = isRtl
    ? [
        {
          badge: "موثّق من القاعدة",
          title: "بيانات غذائية مقاسة وموثّقة",
          desc: "أطعمة محفوظة في قاعدة بيانات ميزانك ومستمدة من مراجع غذائية منظمة ومعتمدة لكل 100 غرام.",
        },
        {
          badge: "محسوب من المكونات",
          title: "حساب تفصيلي للوصفات المنزلية",
          desc: "تُحسب السعرات والماكروز حتمياً عبر كود ميزانك بجمع مساهمة كل مكون وكميته وطريقة تحضيره (نيء مقابل مطبوخ، والزيوت).",
        },
        {
          badge: "تقدير إقليمي أو عام",
          title: "أطباق مركّبة ومتعددة الوصفات",
          desc: "أطباق شعبية تختلف وصفاتها بين بيت وآخر؛ تُعرض بوضوح كتقدير تقريبي مع توضيح عوامل الاختلاف كالزيت وحجم الحصة.",
        },
        {
          badge: "إرشاد بالذكاء الاصطناعي",
          title: "تحليل سياقي ومساعدة يومية",
          desc: "يساعد المساعد الذكي في فهم الوصف واستخلاص المكونات وتقديم نصائح عامة — وهي إرشادية ولا تغني عن استشارة الطبيب أو أخصائي التغذية.",
        },
      ]
    : [
        {
          badge: "Verified Database",
          title: "Sourced & Structured Records",
          desc: "Foods stored in Mizanak's catalog derived from structured nutritional references per 100g.",
        },
        {
          badge: "Ingredient-Calculated",
          title: "Deterministic Recipe Breakdown",
          desc: "Computed server-side by summing individual ingredients, cooking state (raw vs. cooked/dry), oils, and serving proportions.",
        },
        {
          badge: "Regional Estimate",
          title: "Composite & Multi-Recipe Dishes",
          desc: "Traditional dishes whose recipes vary across households; transparently labeled as estimates with clear uncertainty notes.",
        },
        {
          badge: "AI-Assisted Guidance",
          title: "Contextual Everyday Coaching",
          desc: "AI interprets meal descriptions and guides clarification—strictly educational guidance, not medical diagnosis or treatment.",
        },
      ];

  return (
    <div className="min-h-screen bg-off-white">
      <header className="border-b border-border-warm bg-white px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 font-extrabold text-dark-green">
            <MizanLogo size={32} />
            <span className="text-base">{isRtl ? "عن ميزانك" : "About Mizanak"}</span>
          </Link>
          <div className="flex items-center gap-3 text-xs font-bold">
            <button
              type="button"
              onClick={toggleLocale}
              className="inline-flex items-center gap-1 rounded-lg border border-border-warm bg-off-white px-2.5 py-1 text-dark-green hover:bg-white cursor-pointer"
            >
              <Globe className="h-3.5 w-3.5 text-primary-green" aria-hidden="true" />
              {isRtl ? "EN" : "عربي"}
            </button>
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-primary-green hover:underline"
            >
              {isRtl ? (
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {isRtl ? "العودة للمحادثة" : "Back to Chat"}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-8 sm:py-10 space-y-8">
        {/* Hero / Mission Header */}
        <section className="rounded-3xl border border-border-warm bg-white p-6 sm:p-8 space-y-4">
          <div className="inline-flex items-center gap-2 rounded-full border border-primary-green/25 bg-primary-green/5 px-3 py-1 text-xs font-bold text-primary-green">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            {isRtl ? "عن ميزانك — رسالتنا ورؤيتنا" : "About Mizanak — Our Mission & Purpose"}
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold text-dark-green leading-snug">
            {isRtl
              ? "جسرٌ بين ثقافتنا الغذائية الأصيلة وعلم التغذية الحديث"
              : "Connecting Traditional Food Culture with Modern Nutritional Science"}
          </h1>

          <div className="space-y-3 text-sm text-dark-green/85 leading-relaxed">
            <p>
              {isRtl
                ? "ميزانك (Mizanak) منصة تغذية ذكية أُنشئت لجعل المعلومات الغذائية الموثوقة أكثر وضوحاً وسهولةً وفائدةً في الحياة اليومية."
                : "Mizanak is a nutrition-focused platform created to make reliable nutritional information more accessible, understandable, and useful in everyday life."}
            </p>
            <p>
              {isRtl
                ? "رؤيتنا هي توثيق ودعم الفهم الغذائي للأطعمة والوجبات التقليدية المتداولة في المخيمات الفلسطينية ولبنان والمنطقة العربية الأوسع، إلى جانب احتضان المطبخ اللبناني والفلسطيني والعالمي."
                : "Our vision is to document and support the nutritional understanding of traditional foods found in Palestinian refugee camps, Lebanon, and the wider region, while also embracing Lebanese, Palestinian, and international cuisines."}
            </p>
            <p>
              {isRtl
                ? "العديد من أكلاتنا اليومية والتقليدية تحمل قيمة ثقافية وتاريخية كبيرة، لكنها تفتقر غالباً إلى بيانات غذائية منظمة وسهلة الوصول. في ميزانك، نجمع بين علم التغذية، قواعد بيانات الأطعمة المنظّمة، وهندسة البرمجيات والذكاء الاصطناعي لنسدّ هذه الفجوة بمسؤولية وشفافية."
                : "Many everyday traditional meals carry deep cultural and historical importance yet lack structured, accessible nutritional information. Mizanak combines nutritional science, structured food databases, modern software engineering, and artificial intelligence to bridge that gap responsibly."}
            </p>
          </div>
        </section>

        {/* Mission + Philosophy Grid */}
        <div className="grid gap-6 md:grid-cols-12">
          <section className="md:col-span-5 rounded-3xl border border-primary-green/25 bg-dark-green p-6 text-white space-y-3">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-white/10">
              <HeartHandshake className="h-5 w-5 text-accent-orange" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-extrabold">
              {isRtl ? "رسالتنا" : "Our Mission"}
            </h2>
            <p className="text-sm text-white/90 leading-relaxed">
              {isRtl
                ? "بناء منصة تغذية ذكية، شاملة ثقافياً، ومبنية على أسس علمية، تربط المعرفة الغذائية التقليدية بعلم التغذية الحديث لمساعدة كل شخص على فهم طعامه بوعي وبساطة."
                : "To build a culturally inclusive, scientifically informed, and intelligent nutrition platform that connects traditional food knowledge with modern nutritional science."}
            </p>
          </section>

          <section className="md:col-span-7 rounded-3xl border border-border-warm bg-white p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-primary-green" aria-hidden="true" />
              <h2 className="text-base font-extrabold text-dark-green">
                {isRtl ? "فلسفتنا في ميزانك" : "Our Philosophy"}
              </h2>
            </div>
            <ul className="space-y-2.5 text-sm text-dark-green/85">
              {philosophyPoints.map((pt, idx) => (
                <li key={idx} className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent-orange" aria-hidden="true" />
                  <span className="leading-relaxed">{pt}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        {/* Scientific Transparency & Data Classification */}
        <section className="rounded-3xl border border-border-warm bg-white p-6 sm:p-7 space-y-4">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-primary-green" aria-hidden="true" />
            <h2 className="text-base font-extrabold text-dark-green">
              {isRtl ? "الشفافية العلمية وتصنيف البيانات الغذائية" : "Scientific Transparency & Data Classification"}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-dark-green/80 leading-relaxed">
            {isRtl
              ? "لا ندّعي أن كل رقم غذائي هو قياس مخبري مطلق؛ بل نميّز بوضوح داخل ميزانك بين أربعة مستويات للبيانات لتبقى الصورة صادقة وشفافة أمامك دائماً:"
              : "We do not claim every single value is a laboratory measurement. Instead, Mizanak clearly distinguishes four levels of nutritional information so you always know how a number was produced:"}
          </p>
          <div className="grid gap-3.5 sm:grid-cols-2">
            {dataTransparencyLevels.map((item, idx) => (
              <article
                key={idx}
                className="rounded-2xl border border-border-warm bg-off-white p-4 space-y-1.5"
              >
                <span className="inline-flex items-center gap-1 rounded-full bg-white border border-border-warm px-2.5 py-0.5 text-[11px] font-bold text-primary-green">
                  <Sparkles className="h-3 w-3 text-accent-orange" aria-hidden="true" />
                  {item.badge}
                </span>
                <h3 className="text-sm font-extrabold text-dark-green pt-0.5">{item.title}</h3>
                <p className="text-xs text-dark-green/80 leading-relaxed">{item.desc}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Subtle Community Feedback & Support Footer */}
        <footer className="rounded-3xl border border-border-warm bg-white p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-extrabold text-dark-green">
              {isRtl ? "ساهم في تطوير ميزانك" : "Help Us Improve Mizanak"}
            </h2>
            <p className="text-xs text-dark-green/75">
              {isRtl
                ? "هل لديك اقتراح لطبق تقليدي ناقص أو ملاحظة تقنية؟ يسعدنا سماعك."
                : "Missing a traditional dish, have a suggestion, or noticed an issue? We'd love to hear from you."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSupportModal({ open: true, mode: "feedback" })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-primary-green/30 bg-primary-green/5 px-3.5 py-2 text-xs font-bold text-primary-green hover:bg-primary-green/10 transition cursor-pointer"
            >
              <MessageSquareHeart className="h-3.5 w-3.5" aria-hidden="true" />
              {isRtl ? "شاركنا رأيك" : "Share Your Feedback"}
            </button>
            <button
              type="button"
              onClick={() => setSupportModal({ open: true, mode: "error_report" })}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border-warm bg-off-white px-3.5 py-2 text-xs font-bold text-dark-green hover:bg-white transition cursor-pointer"
            >
              <Flag className="h-3.5 w-3.5 text-accent-orange" aria-hidden="true" />
              {isRtl ? "الإبلاغ عن مشكلة" : "Report a Problem"}
            </button>
          </div>
        </footer>
      </main>

      <ReportIssueModal
        key={`${supportModal.open}-${supportModal.mode}`}
        isOpen={supportModal.open}
        isRtl={isRtl}
        initialMode={supportModal.mode}
        defaultFeature="about_page"
        onClose={() => setSupportModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
