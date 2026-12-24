import * as SwitchPrimitive from '@radix-ui/react-switch';
import { cn } from '../../lib/utils';

function Switch({ className, ...props }: React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        'peer inline-flex h-11 w-16 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-muted shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-[state=checked]:bg-primary',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-9 w-9 rounded-full bg-white shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-7 rtl:data-[state=checked]:-translate-x-7" />
    </SwitchPrimitive.Root>
  );
}

export { Switch };
