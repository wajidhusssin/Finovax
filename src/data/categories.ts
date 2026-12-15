import type { ProductCategory, ProductCategorySlug } from '../types/index.ts';

export const PRODUCT_CATEGORIES: ProductCategory[] = [
  {
    slug: 'credit-cards',
    title: 'Credit Cards',
    shortTitle: 'Credit Cards',
    tagline: 'Compare card structures, fee schedules, and reward formats.',
    description:
      'Explore U.S. credit card categories including flat-rate cash back, travel rewards, balance transfer structures, and starter cards using transparent evaluation criteria.',
    heroSummary:
      'Review how annual fees, introductory APR windows, and reward structures differ across card categories before visiting an issuer directly.',
    educationalOverview: [
      'U.S. credit cards fall into distinct functional groups: flat-rate cash-back cards, tiered bonus category cards, travel rewards cards with transfer partners, 0% introductory balance transfer cards, and secured starter cards. Matching the card structure to how you actually spend—and whether you pay statement balances in full every month—matters more than promotional sign-up headlines.',
      'Before applying, always inspect the federal Schumer Box provided by the card issuer. It lists the purchase APR range, balance transfer fee percentage, cash advance APR, annual membership fee, and foreign transaction fee in one standardized table.',
    ],
    seoTitle: 'Compare U.S. Credit Cards & Reward Structures | FinovaX',
    seoDescription:
      'Learn how to compare U.S. cash-back, travel rewards, and balance transfer credit cards side by side using transparent criteria and Schumer Box checklists.',
    comparisonCriteria: [
      'Annual fee structure and fee-waiver conditions',
      'Rewards format (flat-rate cash back vs. rotating categories)',
      'Foreign transaction fees and travel protections',
      'Typical credit profile tier (Good, Excellent, or Starter)',
    ],
    editorialChecklist: [
      'Calculate net rewards after subtracting any annual fee.',
      'Confirm whether balances will be paid in full monthly to avoid interest charges.',
      'Check if foreign transaction fees apply when traveling outside the United States.',
      'Review official Cardmember Agreements and Schumer Boxes on the issuer website.',
    ],
    comparisonDisclosureNote:
      'FinovaX displays only verified offers when available. Actual APRs, annual fees, and card terms are set solely by issuing banks and vary by applicant profile.',
    faqs: [
      {
        question: 'Where do the credit card terms on this page come from?',
        answer:
          'Only verified, active offers approved for display are shown when available. Always verify live APRs, annual fees, and terms directly on the issuing bank’s website before applying.',
      },
      {
        question: 'Does checking comparisons affect my credit score?',
        answer:
          'Browsing educational comparison guides on FinovaX never accesses your credit report. Official pre-qualification or applications happen directly on a provider website.',
      },
      {
        question: 'How should I choose between cash-back and travel rewards?',
        answer:
          'Cash-back cards offer straightforward statement credits or deposits, while travel cards often suit frequent flyers willing to track transfer partners and annual fee credits.',
      },
    ],
  },
  {
    slug: 'personal-loans',
    title: 'Personal Loans',
    shortTitle: 'Personal Loans',
    tagline: 'Evaluate fixed-term installment loan structures and fees.',
    description:
      'Learn how to compare U.S. personal loan terms for debt consolidation, major household expenses, or structured multi-year repayment schedules.',
    heroSummary:
      'Understand origination fees, repayment length trade-offs, and fixed monthly installment structures across U.S. personal loan options.',
    educationalOverview: [
      'Most U.S. personal loans are unsecured, fixed-rate installment loans repaid in equal monthly payments over 24 to 60 months (sometimes longer for larger balances). Because there is no collateral such as a home or car, lenders weigh credit history, verifiable income, and debt-to-income (DTI) ratio closely.',
      'When evaluating personal loans for credit card debt consolidation, compare the standardized Truth in Lending APR—which captures mandatory origination fees—against your existing weighted card APRs, and confirm there are no prepayment penalties if you accelerate payoff.',
    ],
    seoTitle: 'Compare U.S. Personal Loans & APR Terms | FinovaX',
    seoDescription:
      'Explore how U.S. personal loan terms, origination fees, and repayment timelines compare for consolidation and household financing.',
    comparisonCriteria: [
      'Loan amount range and repayment term lengths',
      'Origination fee vs. zero-origination fee structure',
      'Prepayment penalty policies on early payoff',
      'Funding timeline and direct-to-creditor payment options',
    ],
    editorialChecklist: [
      'Compare total repayment cost across 24-, 36-, and 60-month terms, not just monthly payment.',
      'Check whether an origination fee is deducted from loan proceeds.',
      'Verify that the lender does not charge prepayment penalties.',
      'Confirm state availability before submitting an inquiry.',
    ],
    comparisonDisclosureNote:
      'FinovaX displays only verified active offers when available. Loan amounts, APRs, and fee terms are determined exclusively by licensed lenders.',
    faqs: [
      {
        question: 'What factors typically determine personal loan terms in the U.S.?',
        answer:
          'Lenders generally evaluate credit history, verifiable income, debt-to-income ratio, and requested loan term when providing personalized terms.',
      },
      {
        question: 'Why compare APR instead of interest rate alone?',
        answer:
          'Annual Percentage Rate (APR) reflects both the base interest rate and mandatory lender fees such as origination fees, giving a clearer apples-to-apples benchmark.',
      },
    ],
  },
  {
    slug: 'business-loans',
    title: 'Business Loans',
    shortTitle: 'Business Loans',
    tagline: 'Review working capital, term loans, and commercial credit lines.',
    description:
      'Understand U.S. small business financing formats including term loans, revolving lines of credit, SBA-style structures, and equipment financing.',
    heroSummary:
      'Assess repayment frequency, collateral requirements, and minimum operating history benchmarks for U.S. business owners.',
    educationalOverview: [
      'U.S. small business owners face far wider structural variety than consumer borrowers: traditional bank term loans, SBA 7(a) and microloan programs, revolving working capital lines of credit, and equipment financing. Because commercial credit is not covered by the same consumer Truth in Lending disclosures, owners must scrutinize total payback cost carefully.',
      'Maintaining dedicated business banking accounts, at least 6 to 12 months of clean monthly cash-flow statements, and separate tax records puts owners in a stronger position to compare lower-cost commercial credit.',
    ],
    seoTitle: 'Compare U.S. Business Loans & Working Capital | FinovaX',
    seoDescription:
      'Compare small business term loans, lines of credit, and working capital requirements for U.S. business owners.',
    comparisonCriteria: [
      'Financing format (term loan, line of credit, or equipment loan)',
      'Minimum time-in-business and annual revenue thresholds',
      'Personal guarantee and UCC lien requirements',
      'Repayment cadence (monthly vs. weekly)',
    ],
    editorialChecklist: [
      'Match financing duration to the asset or working capital cycle you are funding.',
      'Understand the difference between APR and factor rates on short-term products.',
      'Prepare recent business tax returns, bank statements, and EIN documentation.',
      'Confirm whether early payoff reduces remaining interest costs.',
    ],
    comparisonDisclosureNote:
      'FinovaX displays only verified active offers when available. Commercial underwriting and terms depend on business financials and lender rules.',
    faqs: [
      {
        question: 'What is the difference between a business term loan and a line of credit?',
        answer:
          'A term loan delivers a lump sum repaid on a fixed schedule, whereas a revolving line of credit lets eligible businesses draw funds as needed up to a set limit.',
      },
      {
        question: 'Do small business loans require a personal guarantee?',
        answer:
          'Many U.S. small business lenders require a personal guarantee from majority owners, though requirements vary by product type and collateral.',
      },
    ],
  },
  {
    slug: 'mortgages',
    title: 'Mortgages',
    shortTitle: 'Mortgages',
    tagline: 'Compare fixed-rate, adjustable-rate, and refinance structures.',
    description:
      'Understand U.S. residential mortgage categories including 30-year fixed, 15-year fixed, FHA-style low-down-payment structures, and rate-and-term refinances.',
    heroSummary:
      'Break down points, closing costs, escrow obligations, and amortization horizons with clear U.S. mortgage checklists.',
    educationalOverview: [
      'Choosing a U.S. home mortgage involves balancing monthly cash flow, total lifetime interest, down payment size, and how long you expect to own the property. Federal rules require mortgage lenders to issue a standardized Loan Estimate (LE) within three business days of application, making same-day side-by-side lender comparison practical.',
      'Always evaluate Lender Origination Charges (Section A) alongside discount points, mortgage insurance rules (PMI on conventional loans under 20% down, or MIP on FHA loans), and local property tax/insurance escrow estimates.',
    ],
    seoTitle: 'Compare U.S. Mortgages & Refinance Options | FinovaX',
    seoDescription:
      'Learn how 30-year fixed, 15-year fixed, and refinance mortgage options compare using Loan Estimates, points, and closing cost checklists.',
    comparisonCriteria: [
      'Loan structure (Fixed-rate vs. Adjustable-rate ARM)',
      'Down payment tiers and mortgage insurance rules',
      'Discount points and lender origination fee structure',
      'Lock period duration and closing timeline',
    ],
    editorialChecklist: [
      'Request an official Loan Estimate (LE) from multiple licensed U.S. lenders.',
      'Compare lender fees in Section A alongside discount points.',
      'Factor property taxes, homeowners insurance, and HOA dues into monthly affordability.',
      'Evaluate break-even timeline before paying points or refinancing.',
    ],
    comparisonDisclosureNote:
      'Mortgage rates change daily and depend on property type, LTV, credit profile, and U.S. state. Always request an official Loan Estimate directly from licensed lenders.',
    faqs: [
      {
        question: 'What is the difference between a 15-year and 30-year fixed mortgage?',
        answer:
          'A 30-year term spreads payments over three decades for lower monthly obligations, while a 15-year term typically carries higher monthly payments and lower cumulative interest.',
      },
      {
        question: 'Does FinovaX originate mortgages?',
        answer:
          'No. FinovaX is an independent informational and comparison website and is not a mortgage lender or broker.',
      },
    ],
  },
  {
    slug: 'auto-loans',
    title: 'Auto Loans',
    shortTitle: 'Auto Loans',
    tagline: 'Compare new, used, and auto refinance loan structures.',
    description:
      'Review U.S. auto financing paths including direct bank pre-approvals, credit union financing, and refinancing options for existing car loans.',
    heroSummary:
      'Learn how term length, vehicle age limits, and down payments shape total vehicle financing cost.',
    educationalOverview: [
      'Auto buyers in the United States can obtain financing directly from a bank or credit union before visiting a dealership, or arrange dealer-facilitated financing at the point of sale. Securing a direct pre-approval first sets an objective benchmark so you can negotiate the out-the-door vehicle price separately from financing terms.',
      'Pay close attention to loan term length (48 vs. 60 vs. 72+ months). Extended terms reduce monthly installments but slow principal paydown during peak early-year depreciation, raising the risk of negative equity.',
    ],
    seoTitle: 'Compare U.S. Auto Loans & Refinancing | FinovaX',
    seoDescription:
      'Compare direct auto pre-approvals, vehicle financing terms, and auto loan refinance structures before visiting a dealership.',
    comparisonCriteria: [
      'Eligible loan purpose (new purchase, used purchase, or refinance)',
      'Maximum vehicle age and mileage thresholds',
      'Term length options (36 to 72 months)',
      'Pre-approval window and dealership acceptance',
    ],
    editorialChecklist: [
      'Secure a direct pre-approval quote before negotiating at a dealership.',
      'Avoid stretching loan terms solely to hit a target monthly payment.',
      'Compare out-the-door vehicle price separately from financing terms.',
      'Review GAP coverage and extended warranty add-ons independently.',
    ],
    comparisonDisclosureNote:
      'FinovaX displays only verified active offers when available. Actual auto loan APRs and vehicle eligibility depend on the lender and state rules.',
    faqs: [
      {
        question: 'Why get pre-approved for an auto loan before visiting a dealer?',
        answer:
          'Walking in with a benchmark financing offer helps you separate vehicle price negotiation from financing terms and compare dealer-arranged options clearly.',
      },
      {
        question: 'When might auto loan refinancing make sense?',
        answer:
          'Borrowers sometimes explore refinancing if their credit profile has improved since purchase or if they originally accepted higher-cost dealership financing.',
      },
    ],
  },
  {
    slug: 'insurance',
    title: 'Insurance',
    shortTitle: 'Insurance',
    tagline: 'Compare auto, homeowners, renters, and term life coverage.',
    description:
      'Explore key U.S. personal insurance categories, deductible trade-offs, and coverage limit explanations before requesting quotes.',
    heroSummary:
      'Evaluate coverage limits, deductible choices, and bundling mechanics before requesting personalized quotes from licensed carriers.',
    educationalOverview: [
      'Personal auto, homeowners, and renters policies are regulated primarily at the U.S. state level, meaning minimum liability requirements and underwriting rules vary across states. Rather than stripping coverage down solely to lower monthly premiums, households benefit most by keeping strong liability protection while adjusting deductibles to fit emergency savings.',
      'When requesting quotes from multiple carriers, verify that every quote uses matching bodily injury/property damage limits, dwelling replacement-cost terms, and deductible levels.',
    ],
    seoTitle: 'Compare U.S. Auto, Home & Life Insurance Coverage | FinovaX',
    seoDescription:
      'Understand auto, homeowners, and term life insurance policy structures, deductibles, and state licensing checks.',
    comparisonCriteria: [
      'Coverage category (Auto, Homeowners, Renters, or Term Life)',
      'Deductible options and out-of-pocket limit structure',
      'Multi-policy bundling and claims support availability',
      'State licensing and underwriting requirements',
    ],
    editorialChecklist: [
      'Compare identical liability limits and deductibles across every quote.',
      'Check policy exclusions, replacement-cost vs. actual-cash-value clauses.',
      'Review independent financial strength ratings for insurance underwriters.',
      'Re-shop policies annually or after major life or household changes.',
    ],
    comparisonDisclosureNote:
      'Policy availability, premiums, and underwriting rules are regulated at the U.S. state level by licensed insurers. Verify all policy documents directly with the carrier.',
    faqs: [
      {
        question: 'How are actual insurance premiums determined?',
        answer:
          'Licensed carriers calculate premiums using underwriting details such as ZIP code, driving or claims history, coverage limits, deductibles, and property data.',
      },
      {
        question: 'What is the trade-off between deductible and premium?',
        answer:
          'Choosing a higher deductible generally lowers regular premium payments while increasing the amount you pay out of pocket if you file a covered claim.',
      },
    ],
  },
  {
    slug: 'credit-building',
    title: 'Credit Building',
    shortTitle: 'Credit Building',
    tagline: 'Review secured cards, builder loans, and credit monitoring.',
    description:
      'Compare U.S. credit-building tools designed for consumers establishing credit history, rebuilding after setbacks, or tracking bureau reporting.',
    heroSummary:
      'Understand security deposit rules, three-bureau reporting practices, and transparent monthly fee structures.',
    educationalOverview: [
      'Establishing or rebuilding U.S. credit relies on two core behaviors over time: paying every reported obligation on time and maintaining low revolving credit utilization. Tools like secured credit cards (backed by a refundable security deposit) and credit-builder installment loans can help establish reported payment history when managed carefully.',
      'Before enrolling in any credit-building product, confirm whether it reports to all three nationwide consumer credit bureaus—Equifax, Experian, and TransUnion—and inspect monthly membership fees or deposit refund conditions.',
    ],
    seoTitle: 'Compare U.S. Credit Building Tools & Secured Cards | FinovaX',
    seoDescription:
      'Explore secured cards, credit-builder installment accounts, and three-bureau credit reporting fundamentals for U.S. consumers.',
    comparisonCriteria: [
      'Product mechanism (secured card, credit-builder loan, or rent reporting)',
      'Reporting coverage across Equifax, Experian, and TransUnion',
      'Security deposit requirement or monthly subscription fee',
      'Graduation path to unsecured credit products',
    ],
    editorialChecklist: [
      'Confirm whether the product reports payment history to all three major U.S. credit bureaus.',
      'Verify all monthly membership or setup fees before enrolling.',
      'Keep credit utilization low and prioritize on-time monthly payments.',
      'Check whether a security deposit is refundable upon account closure or upgrade.',
    ],
    comparisonDisclosureNote:
      'FinovaX displays only verified active offers when available. No financial product or platform can guarantee specific credit score increases.',
    faqs: [
      {
        question: 'Can any financial product guarantee a specific credit score increase?',
        answer:
          'No. Credit scores depend on multiple factors in your credit files, including payment history, utilization, and account age. Avoid any service claiming guaranteed score jumps.',
      },
      {
        question: 'How does a credit-builder loan differ from a traditional personal loan?',
        answer:
          'In a typical credit-builder loan, funds are held in a locked savings or CD account while you make scheduled payments, and released to you after the term ends.',
      },
    ],
  },
  {
    slug: 'banking-savings',
    title: 'Banking and Savings',
    shortTitle: 'Banking & Savings',
    tagline: 'Compare checking, high-yield savings, and CD structures.',
    description:
      'Review U.S. consumer deposit accounts including online high-yield savings, fee-free checking structures, certificates of deposit, and money market accounts.',
    heroSummary:
      'Compare monthly maintenance fees, ATM network access, minimum deposit rules, and FDIC or NCUA insurance coverage fundamentals.',
    educationalOverview: [
      'Modern U.S. households often pair a low-fee checking account for daily bill pay with a high-yield savings account or Certificate of Deposit (CD) for emergency reserves and near-term goals. Evaluating APY alongside fee waiver rules, ACH transfer speed, and ATM access helps prevent hidden drag on cash reserves.',
      'Above all, verify whether the institution is directly insured by the FDIC (for banks) or NCUA (for federally insured credit unions), or—when using a non-bank fintech platform—read the partner bank disclosure carefully.',
    ],
    seoTitle: 'Compare U.S. Banking & High-Yield Savings Accounts | FinovaX',
    seoDescription:
      'Compare checking, high-yield savings, and CD structures using FDIC/NCUA insurance checks and transparent fee checklists.',
    comparisonCriteria: [
      'Account type (Checking, High-Yield Savings, CD, or Money Market)',
      'Monthly maintenance fee and waiver requirements',
      'Minimum opening deposit and balance tiers',
      'FDIC or NCUA deposit insurance verification',
    ],
    editorialChecklist: [
      'Verify FDIC bank insurance or NCUA credit union coverage up to applicable limits.',
      'Check monthly fee waiver conditions, overdraft rules, and wire transfer fees.',
      'Review early withdrawal penalties before locking funds in a Certificate of Deposit.',
      'Confirm ACH transfer timelines and mobile check deposit limits.',
    ],
    comparisonDisclosureNote:
      'FinovaX displays only verified active offers when available. Actual deposit yields (APY) are variable and set solely by each financial institution.',
    faqs: [
      {
        question: 'What does APY mean for a savings account?',
        answer:
          'Annual Percentage Yield (APY) represents the annualized return on a deposit account taking compounding frequency into account.',
      },
      {
        question: 'Why verify FDIC or NCUA insurance on U.S. deposit accounts?',
        answer:
          'FDIC coverage (for member banks) and NCUA coverage (for federally insured credit unions) protect eligible depositor balances up to statutory limits per ownership category.',
      },
    ],
  },
];

export function getCategoryBySlug(slug: ProductCategorySlug): ProductCategory | undefined {
  return PRODUCT_CATEGORIES.find((cat) => cat.slug === slug);
}
