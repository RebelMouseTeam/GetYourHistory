import { Footer, Header } from '@/components/Chrome';
import IntakeForm from '@/components/IntakeForm';

export default function Home() {
  return (
    <>
      <Header step={1} />
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        <IntakeForm />
      </main>
      <Footer />
    </>
  );
}
