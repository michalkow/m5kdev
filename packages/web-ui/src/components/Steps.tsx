import { Check } from "lucide-react";
import type React from "react";
import { cn } from "../lib/utils";
import { Badge } from "./ui/badge";
import { Separator } from "./ui/separator";

export interface Step {
  id: string;
  title: string;
  description?: string;
  status: "completed" | "current" | "upcoming";
}

export interface StepsProps {
  steps: Step[];
  className?: string;
  onStepClick?: (step: number) => void;
}

interface StepListProps {
  steps: Step[];
  orientation: "vertical" | "horizontal";
  responsive?: boolean;
  onStepClick?: StepsProps["onStepClick"];
}

function StepList({ steps, orientation, responsive, onStepClick }: StepListProps) {
  const vertical = orientation === "vertical";
  const listClassName = vertical
    ? cn(responsive && "lg:hidden", "space-y-6")
    : cn(responsive ? "hidden lg:flex" : "flex", "items-center justify-between");

  return (
    <ol className={listClassName}>
      {steps.map((step, index) => {
        const completed = step.status === "completed";
        const upcoming = step.status === "upcoming";
        const badge = (
          <Badge
            variant={upcoming ? "outline" : "default"}
            className={cn(
              "h-10 w-10 rounded-full p-0 flex items-center justify-center",
              !completed && "text-sm font-medium",
              upcoming && "bg-background"
            )}
          >
            {completed ? <Check className="h-5 w-5" /> : index + 1}
          </Badge>
        );
        const content = (
          <>
            <div className={vertical ? "flex-shrink-0" : "relative z-10 flex-shrink-0"}>
              {completed && responsive ? (
                <button type="button" onClick={() => onStepClick?.(index)}>
                  {badge}
                </button>
              ) : (
                badge
              )}
            </div>
            <div className={vertical ? "ml-4 min-w-0 flex-1" : "mt-3 text-center max-w-32"}>
              <p
                className={cn(
                  "text-sm font-medium",
                  upcoming ? "text-muted-foreground" : "text-foreground"
                )}
              >
                {step.title}
              </p>
              {step.description && (
                <p
                  className={cn(
                    vertical ? "text-sm mt-1" : "text-xs mt-1",
                    upcoming ? "text-muted-foreground/60" : "text-muted-foreground"
                  )}
                >
                  {step.description}
                </p>
              )}
            </div>
          </>
        );

        return (
          <li
            key={step.id}
            className={vertical ? "relative" : "relative flex flex-col items-center flex-1"}
          >
            {vertical ? <div className="flex items-start">{content}</div> : content}
            {index !== steps.length - 1 && (
              <div
                className={
                  vertical
                    ? "absolute left-5 top-10 -ml-px mt-2 h-6"
                    : "absolute left-1/2 top-5 w-full h-0.5 -z-10"
                }
              >
                <Separator
                  orientation={orientation}
                  className={cn(
                    vertical ? "h-full" : "w-full",
                    completed ? "bg-primary" : "bg-muted-foreground/20"
                  )}
                />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export const Steps: React.FC<StepsProps> = ({ steps, className, onStepClick }) => {
  return (
    <nav aria-label="Progress" className={cn("w-full", className)}>
      <StepList steps={steps} orientation="vertical" responsive onStepClick={onStepClick} />
      <StepList steps={steps} orientation="horizontal" responsive onStepClick={onStepClick} />
    </nav>
  );
};

export const VerticalSteps: React.FC<StepsProps> = ({ steps, className }) => {
  return (
    <nav aria-label="Progress" className={cn("", className)}>
      <StepList steps={steps} orientation="vertical" />
    </nav>
  );
};

export interface HorizontalStepsProps {
  steps: Step[];
  className?: string;
}

export const HorizontalSteps: React.FC<HorizontalStepsProps> = ({ steps, className }) => {
  return (
    <nav aria-label="Progress" className={cn("w-full", className)}>
      <StepList steps={steps} orientation="horizontal" />
    </nav>
  );
};

Steps.displayName = "Steps";
VerticalSteps.displayName = "VerticalSteps";
HorizontalSteps.displayName = "HorizontalSteps";
