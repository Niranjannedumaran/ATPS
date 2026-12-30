import React, { useState } from 'react';
import { Lock, User, AlertCircle, Clock } from 'lucide-react';
import { useCrm } from '@/context/CrmContext';
import { Button, Card, CardBody, Field, Input } from '@/components/ui/Primitives';
import { BisHallmarkLogo } from '@/components/print/BisHallmarkLogo';

export const LoginPage: React.FC = () => {
  const { db, login } = useCrm();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await login(username, password);
    if (!res.ok) {
      setError(res.error || 'Invalid User ID or password.');
      return;
    }
    setError('');
  };

  return (
    <div className="min-h-screen bg-canvas flex flex-col items-center justify-center p-4">
      <Card className="w-full max-w-md shadow-xl border-line-strong">
        <CardBody className="p-7 space-y-6">
          <div className="text-center space-y-2">
            <div className="flex justify-center">
              <BisHallmarkLogo className="w-16 h-14" showLabel={false} />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-ink">
              {db.settings.shopName}
            </h1>
            <p className="text-xs text-ink-secondary">
              Sign in with your Admin ID &amp; Password. All gold rates, customers &amp; records stay shared live across every admin.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <Field label="Admin ID (Username)" required>
              <div className="relative">
                <User className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  required
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="father / rishi / wife / jeeva"
                  className="pl-9"
                />
              </div>
            </Field>
            <Field label="Password" required>
              <div className="relative">
                <Lock className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  required
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="pl-9"
                />
              </div>
            </Field>

            {error && (
              <div className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-xs text-danger">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <Button variant="gold" size="lg" type="submit" className="w-full">
              Sign In to CRM
            </Button>
          </form>

          <p className="text-center text-[11px] text-ink-muted">
            Your name will automatically fill as Salesperson &amp; Managing Admin on bills you create.
          </p>
          <p className="flex items-start justify-center gap-1.5 text-center text-[10.5px] leading-relaxed text-ink-muted/90">
            <Clock className="w-3.5 h-3.5 mt-px shrink-0 text-gold" />
            <span>
              Closing the tab or browser keeps you signed in for <strong>15 minutes</strong> on this
              device; after that the session expires. Use <strong>Logout</strong> to end it immediately.
            </span>
          </p>
        </CardBody>
      </Card>
    </div>
  );
};
