import type { FinancialGuide } from '../types/index.ts';

export const FEATURED_GUIDES: FinancialGuide[] = [
  {
    id: 'guide-credit-card-math',
    title: 'How to Compare U.S. Credit Card Rewards Without Overpaying in Fees',
    categorySlug: 'credit-cards',
    categoryLabel: 'Credit Cards',
    readTime: '6 min read',
    updatedLabel: 'Editorial Guide · U.S. Edition',
    summary:
      'A practical framework for weighing flat-rate cash back against annual-fee travel cards, foreign transaction charges, and introductory APR windows.',
    imagePath: '/src/assets/images/guide_credit_cards_1797005942864.jpg',
    imageAlt: 'Matte navy and emerald metal financial cards resting on white travertine stone',
    sections: [
      {
        heading: '1. Start with your actual annual spending mix',
        body: 'Before comparing reward multipliers, review 12 months of household statements across groceries, dining, fuel, and general purchases. A high headline multiplier only helps if it aligns with recurring spending rather than discretionary outliers.',
      },
      {
        heading: '2. Calculate net value after annual fees',
        body: 'Subtract the annual fee from realistic estimated rewards—not promotional welcome bonuses alone. If a $0-annual-fee flat-rate card produces nearly the same ongoing return without tracking rotating categories, simplicity often wins.',
      },
      {
        heading: '3. Check APR terms even if you pay in full',
        body: 'Paying statement balances in full avoids purchase interest, yet knowing the ongoing variable APR and balance transfer fee schedule protects you if unexpected expenses force you to carry a balance temporarily.',
      },
    ],
    keyChecklist: [
      'Read the Schumer Box fee table on the issuer website before applying.',
      'Confirm whether statement credits require monthly enrollment or specific merchants.',
      'Verify all current rates, rewards, and cardmember disclosures directly with the issuing bank.',
    ],
  },
  {
    id: 'guide-mortgage-loan-estimate',
    title: 'Reading a U.S. Mortgage Loan Estimate: Rates, Points, and Closing Costs',
    categorySlug: 'mortgages',
    categoryLabel: 'Mortgages',
    readTime: '8 min read',
    updatedLabel: 'Editorial Guide · U.S. Edition',
    summary:
      'Learn how to compare multiple mortgage offers using standardized federal Loan Estimate forms, discount point math, and escrow breakdowns.',
    imagePath: '/src/assets/images/guide_home_mortgage_1797005943609.jpg',
    imageAlt: 'Contemporary American residential home exterior with landscaped lawn at golden hour',
    sections: [
      {
        heading: '1. Compare Section A lender charges side by side',
        body: 'When comparing multiple mortgage lenders on the same day, look directly at Page 2, Section A (Origination Charges) of each standardized Loan Estimate. One lender may advertise a slightly lower rate while charging higher origination fees or discount points.',
      },
      {
        heading: '2. Understand discount points vs. break-even timing',
        body: 'Paying upfront discount points lowers the note rate, but only pays off if you keep the mortgage past the break-even month. Divide the upfront point cost by the monthly payment reduction to see how many months it takes to recover that cash.',
      },
      {
        heading: '3. Separate escrowed taxes and insurance from lender fees',
        body: 'Property taxes and homeowners insurance are determined by your local county and insurer—not your mortgage lender. Always compare principal, interest, and lender-controlled fees independently from third-party escrow estimates.',
      },
    ],
    keyChecklist: [
      'Request standardized Loan Estimates on the same business day for accurate comparison.',
      'Verify whether a quoted rate is locked or floating.',
      'Account for private mortgage insurance (PMI) if putting down less than 20% on conventional loans.',
    ],
  },
  {
    id: 'guide-business-banking-cashflow',
    title: 'Separating Personal and Business Finances: Banking & Capital Basics',
    categorySlug: 'business-loans',
    categoryLabel: 'Business & Banking',
    readTime: '5 min read',
    updatedLabel: 'Editorial Guide · U.S. Edition',
    summary:
      'Why U.S. sole proprietors and LLCs compare dedicated business checking, high-yield reserves, and structured working capital before borrowing.',
    imagePath: '/src/assets/images/guide_business_banking_1797005943832.jpg',
    imageAlt: 'Modern American small business studio desk with ledger notebook and tablet chart',
    sections: [
      {
        heading: '1. Build clean cash-flow records first',
        body: 'Dedicated business checking accounts simplify bookkeeping, quarterly estimated taxes, and commercial underwriting. Lenders commonly review 3 to 12 months of business bank statements when evaluating cash-flow stability.',
      },
      {
        heading: '2. Match capital structure to the job',
        body: 'Use revolving lines of credit for short-term working capital timing gaps, and fixed-term loans or equipment financing for multi-year investments. Avoid financing long-lived assets with high-cost short-term advances.',
      },
      {
        heading: '3. Verify FDIC pass-through coverage on fintech accounts',
        body: 'If evaluating an online business banking platform rather than a chartered bank, check the partner bank disclosure and understand how FDIC insurance applies to held deposits.',
      },
    ],
    keyChecklist: [
      'Prepare your EIN, formation documents, and recent business tax filings.',
      'Compare APR equivalents rather than flat fee quotes alone.',
      'Maintain an accessible operating reserve in a verified deposit account.',
    ],
  },
];
