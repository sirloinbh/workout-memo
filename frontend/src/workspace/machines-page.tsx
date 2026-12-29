import { Dumbbell } from 'lucide-react';
import { useState } from 'react';

import { List, ListItem } from '../components/list';
import { Button } from '../components/ui/button';
import { Card, CardHeader, CardTitle } from '../components/ui/card';
import { EmptyState } from '../components/ui/empty-state';
import { PageHeader } from '../components/ui/page-header';
import { SegmentedControl } from '../components/ui/segmented-control';
import { SkeletonList } from '../components/ui/skeleton';
import { AddIcon, ICON_SIZE } from '../lib/icons';
import { MachineEditor } from './machine-editor';
import { type ListState, type Machine, officialLabel, type OfficialWeight } from './model';
import { useWrite } from './use-write';

/** The machine library, filtered by brand. */
export function MachinesPage({
  machines,
  state,
  brands,
  officialWeights,
}: {
  machines: Machine[];
  state: ListState;
  brands: { id: number; name: string }[];
  officialWeights: OfficialWeight[] | null;
}) {
  // #576: the page owns its header, the machine editor and its writes; only the machine and brand lists refetch.
  const [brand, setBrand] = useState(0);
  const [machineEditor, setMachineEditor] = useState<Partial<Machine> | null>(null);
  const write = useWrite();
  return (
    <>
      <PageHeader
        className="mb-6 md:mb-9"
        title="Machine Library"
        actions={
          <Button
            // #533: icon only; the accessible name and tooltip carry the action's text.
            size="icon"
            aria-label="Add machine"
            title="Add machine"
            onClick={() => {
              const firstBrand = brand || brands[0]?.id;
              setMachineEditor({
                ...(firstBrand ? { brand_id: firstBrand } : {}),
                name: '',
                base_weight: null,
                notes: '',
                official_weight_id: null,
              });
            }}
          >
            <AddIcon aria-hidden />
          </Button>
        }
      />
      <SegmentedControl
        label="Brand"
        className="mb-6"
        options={[
          { value: '0', label: 'All brands' },
          ...brands.map((b) => ({ value: String(b.id), label: b.name })),
        ]}
        value={String(brand)}
        onValueChange={(value) => setBrand(Number(value))}
      />
      <Card className="gap-0 py-0 shadow-none">
        <CardHeader className="px-4 pt-5 md:px-6 md:pt-6">
          <CardTitle asHeading="h2" className="text-body font-semibold">
            Machine Library
          </CardTitle>
        </CardHeader>
        {state === 'loading' ? (
          <div aria-busy="true" aria-label="Machine list" className="px-6 py-6">
            <p role="status" className="sr-only">
              Loading machines…
            </p>
            <SkeletonList />
          </div>
        ) : state === 'failed' ? null : machines.filter((m) => !brand || m.brand_id === brand)
            .length === 0 ? (
          <EmptyState
            className="m-4 md:m-6"
            headingLevel="h3"
            icon={<Dumbbell />}
            title="Register your own machine"
          />
        ) : (
          <List aria-label="Machine" className="px-4 py-1 md:px-6 md:py-3">
            {machines
              .filter((m) => !brand || m.brand_id === brand)
              .map((m) => (
                <ListItem
                  data-slot="machine-row"
                  className="flex-wrap gap-3 py-4 md:flex-nowrap md:gap-4"
                  key={m.id}
                >
                  <div
                    aria-hidden
                    className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted text-foreground"
                  >
                    <Dumbbell className={ICON_SIZE.feature} />
                  </div>
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere] max-md:basis-[calc(100%-3.625rem)]">
                    <h3 className="text-body-sm font-semibold">{m.name}</h3>
                    <p className="mt-1 text-meta text-muted-foreground">
                      {m.brand}
                      {m.single_joint ? ' · Single-joint' : ''} · {m.notes || 'No memo'}
                    </p>
                    {m.official_status && (
                      <p className="mt-1 text-meta text-muted-foreground">
                        Official reference ({m.official_model_name}
                        {m.official_setting ? ` · ${m.official_setting}` : ''}):{' '}
                        {officialLabel({
                          status: m.official_status,
                          raw_value: m.official_raw_value,
                          raw_unit: m.official_raw_unit,
                          weight_kg: m.official_weight_kg,
                          basis: m.official_basis,
                        })}
                        {m.official_source_url && (
                          <>
                            {' · '}
                            <a
                              className="text-foreground underline underline-offset-4"
                              href={m.official_source_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Source
                            </a>
                            {` (checked ${m.official_checked_date})`}
                          </>
                        )}
                      </p>
                    )}
                  </div>
                  <strong className="text-body-sm font-medium whitespace-nowrap max-md:ml-14.5">
                    {m.base_weight === null ? 'Not entered' : `${m.base_weight} kg`}
                  </strong>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="max-md:ml-auto"
                    onClick={() =>
                      setMachineEditor({
                        ...m,
                        base_weight: m.base_weight,
                      })
                    }
                  >
                    Edit
                  </Button>
                </ListItem>
              ))}
          </List>
        )}
      </Card>
      {machineEditor && (
        <MachineEditor
          machineEditor={machineEditor}
          setMachineEditor={setMachineEditor}
          brands={brands}
          officialWeights={officialWeights}
          write={write}
        />
      )}
    </>
  );
}
