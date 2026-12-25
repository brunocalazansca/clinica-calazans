import { Toaster as Sonner } from "sonner";
import styles from "./Toaster.module.scss";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  return (
    <Sonner
      theme="light"
      toastOptions={{
        classNames: {
          toast: styles.toast ?? "",
          description: styles.description ?? "",
          actionButton: styles.actionButton ?? "",
          cancelButton: styles.cancelButton ?? "",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
