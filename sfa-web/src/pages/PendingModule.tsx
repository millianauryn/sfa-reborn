import { Icon } from '../components/Icon';
import PageHeader from '../components/PageHeader';

// Honest placeholder for design pages whose backend domain does not exist
// yet (live GPS tracking, visits, call plan, outlets). Same design language.
export default function PendingModule({ title, description, icon }: {
  title: string;
  description: string;
  icon: string;
}) {
  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader title={title} description={description} />

      <section className="bg-pure-white border border-light-outline-variant rounded-lg p-8 flex flex-col items-center justify-center gap-3 text-center">
        <span className="w-14 h-14 rounded-dock bg-map-ground border border-light-outline-variant flex items-center justify-center text-light-on-surface-variant">
          <Icon name={icon} size={26} />
        </span>
        <div className="flex flex-col gap-1">
          <h2 className="font-headline text-headline-md text-light-on-surface">Modul Menyusul</h2>
          <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
            Halaman ini mengikuti desain SFA Return, namun data pendukungnya
            (endpoint backend untuk domain ini) belum tersedia. Layout akan aktif
            begitu modul data-nya dibangun.
          </p>
        </div>
      </section>
    </main>
  );
}
