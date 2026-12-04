import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ForesightExplanation } from '@/lib/foresight/types';

export function ExplanationPanel({ explanation }: { explanation: ForesightExplanation }) {
  return (
    <Card data-testid="foresight-explanations">
      <CardHeader>
        <CardTitle>Why this happens</CardTitle>
        <CardDescription>Every conclusion comes from the scenario inputs.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-2 lg:col-span-2">
          <h3 className="text-sm font-medium">Outcome</h3>
          {explanation.summary.map((line) => (
            <p key={line} className="text-sm text-muted-foreground">{line}</p>
          ))}
          {explanation.warnings.length > 0 && (
            <div className="space-y-1 pt-2">
              {explanation.warnings.map((warning) => (
                <p key={warning} className="text-sm text-warning">{warning}</p>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Assumptions</h3>
          {explanation.assumptions.map((line) => (
            <p key={line} className="text-sm text-muted-foreground">{line}</p>
          ))}
        </div>
        <div className="space-y-2 lg:col-span-3">
          <h3 className="text-sm font-medium">Largest baseline drivers</h3>
          {explanation.drivers.length > 0 ? (
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {explanation.drivers.map((line) => (
                <p key={line} className="text-sm text-muted-foreground">{line}</p>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No recurring or variable baseline drivers.</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
