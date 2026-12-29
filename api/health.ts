export default function handler(_req: unknown, res: { status: (c: number) => { json: (b: unknown) => void } }) {
  res.status(200).json({
    status: 'ok',
    app: 'R.JewelleryShopCRM — APTS Jewellers',
    version: '1.0.0',
    timestamp: new Date().toISOString(),
  });
}
