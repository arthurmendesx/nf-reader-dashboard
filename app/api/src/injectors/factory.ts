// Copied from flash-survey-backend (src/injectors/factory.ts).

type UnionToIntersection<U> = (U extends any ? (k: U) => void : never) extends (
  k: infer I,
) => void
  ? I
  : never;

type MergeUnionObjs<U> = UnionToIntersection<U> extends infer O
  ? { [K in keyof O]: O[K] }
  : never;

/* eslint-disable @typescript-eslint/no-explicit-any */
type InstancesRef = { [key in string]: new (...args: any[]) => any };

type InstancesState<Instances extends InstancesRef> = {
  [Key in keyof Instances]: InstanceType<Instances[Key]>;
};

const unCreatedInstances: Record<string, any> = {};

const registeredInstances: Record<string, any> = {};

type SubInstances<Instances extends InstancesRef, RequestedInstances extends keyof Instances> = {
  [Key in RequestedInstances]: Exclude<InstancesState<Instances>[Key], undefined>;
};

export type ClassExtender<
  Instances extends InstancesRef,
  RequestedInstances extends keyof Instances,
> = new (instances?: Partial<SubInstances<Instances, RequestedInstances>>) => SubInstances<
  Instances,
  RequestedInstances
>;

type MergedRootInstances<
  //
  Instances extends InstancesRef,
  RequestedInstances extends keyof Instances,
> = new (instances?: Partial<SubInstances<Instances, RequestedInstances>>) => MergeUnionObjs<
  SubInstances<Instances, RequestedInstances>[RequestedInstances]
>;

interface IInjector<Instances extends InstancesRef> {
  /**
   * Receive all the instances passed in
   *
   * @param wantedInstances Instances you want to use
   */
  provide<RequestedInstances extends keyof Instances>(
    ...wantedInstances: RequestedInstances[]
  ): SubInstances<Instances, RequestedInstances>;

  /**
   * Ensures each instance is present on the result, useful when your handler may need other arguments to be instantiated,
   *
   * @param params An object that may contain your instances
   * @param wantedInstances The instances you need to ensure that are present
   */
  ensure<RequestedInstances extends keyof Instances>(
    params: { [Key in RequestedInstances]?: Instances[Key] },
    ...wantedInstances: RequestedInstances[]
  ): SubInstances<Instances, RequestedInstances>;

  /**
   * Crate a "mini injector" to reference within a file
   *
   * Useful if you want to play around handlers arguments
   *
   * @param wantedInstances Instances to have inside this context
   */
  context<RequestedInstances extends keyof Instances>(
    ...wantedInstances: RequestedInstances[]
  ): {
    provide: () => SubInstances<Instances, RequestedInstances>;

    ensure: (
      params: Partial<SubInstances<Instances, RequestedInstances>>,
    ) => SubInstances<Instances, RequestedInstances>;
  };

  /**
   * Extend you existing injector with more instances
   *
   * Useful if you have a class of handlers (eg services) that may depended on each other
   *
   * @param newInstances Instances to be added to the injector
   */
  extend<ExtendInstances extends InstancesRef>(
    newInstances: ExtendInstances,
  ): IInjector<Instances & ExtendInstances>;

  /**
   * Dumps all the instances on the injector. Useful if you need all and don't want to cite every.
   * It's best to always directly indicate which ones you want
   */
  dump(): InstancesState<Instances>;

  /**
   * Ejects the params used to create this instance. Niche use-case, safely ignore it
   */
  eject(): Instances;

  /**
   * Merges two injectors to create a new one, consisting of all the instances they both had
   *
   * @param injector Which injector to merge to
   */
  merge<OtherInjector extends { eject(): any }>(
    injector: OtherInjector,
  ): IInjector<Instances & ReturnType<OtherInjector['eject']>>;

  /**
   *  Creates a class that has all the instances you may need for you to extend
   *
   * @param wantedInstances Which instances should this class have
   */
  class<RequestedInstances extends keyof Instances>(
    ...wantedInstances: RequestedInstances[]
  ): ClassExtender<Instances, RequestedInstances>;

  /**
   *  Creates a class that has all the instances available
   *  and ready to use
   */
  rootClass(): ClassExtender<Instances, keyof Instances>;

  /**
   *  Creates a class that **merges** all the methods from all
   *  the classes available
   *
   *  This does not handle clashes at all, its simply a A & B
   *
   *  If you use rootClass() your usage is this.SOME_INSTANCE.method()
   *
   *  If you use mergedRootClass() your usage is this.method()
   */
  mergedRootClass(): MergedRootInstances<Instances, keyof Instances>;

  _instances: Instances;
}

export class Injector<Instances extends InstancesRef> implements IInjector<Instances> {
  private instances: InstancesState<Instances>;

  private arguments: Instances;

  public _instances!: Instances;

  constructor(instances: Instances) {
    this.instances = this.buildInstances(instances);
    this.arguments = instances;
  }

  private buildInstances<Inst extends InstancesRef>(ref: Inst): InstancesState<Inst> {
    return Object.fromEntries(
      Object.entries(ref).map(([key, Instance]) => {
        if (!unCreatedInstances[key]) unCreatedInstances[key] = Instance;

        const instance = registeredInstances[key] ?? new Instance();

        registeredInstances[key] = instance;

        return [key, instance];
      }),
    ) as InstancesState<Inst>;
  }

  provide<RequestedInstances extends keyof Instances>(
    ...wantedInstances: RequestedInstances[]
  ): SubInstances<Instances, RequestedInstances> {
    return Object.fromEntries(
      wantedInstances.map((instance) => [instance, this.instances[instance]]),
    ) as unknown as SubInstances<Instances, RequestedInstances>;
  }

  ensure<RequestedInstances extends keyof Instances>(
    params: { [Key in RequestedInstances]?: Instances[Key] },
    ...wantedInstances: RequestedInstances[]
  ): SubInstances<Instances, RequestedInstances> {
    return {
      ...(Object.fromEntries(
        wantedInstances.map((instance) => [instance, this.instances[instance]]),
      ) as unknown as SubInstances<Instances, RequestedInstances>),

      ...params,
    };
  }

  context<RequestedInstances extends keyof Instances>(
    ...wantedInstances: RequestedInstances[]
  ): {
    provide: () => SubInstances<Instances, RequestedInstances>;
    ensure: (
      params: Partial<SubInstances<Instances, RequestedInstances>>,
    ) => SubInstances<Instances, RequestedInstances>;
  } {
    return {
      provide: () => this.provide(...wantedInstances),

      ensure: (params) => this.ensure(params, ...wantedInstances),
    };
  }

  dump(): InstancesState<Instances> {
    return this.instances;
  }

  eject(): Instances {
    return this.arguments;
  }

  merge<OtherInjector extends { eject(): any }>(
    injector: OtherInjector,
  ): IInjector<Instances & ReturnType<OtherInjector['eject']>> {
    return new Injector({
      ...this.arguments,
      ...injector.eject(),
    }) as IInjector<Instances & ReturnType<OtherInjector['eject']>>;
  }

  extend<ExtendInstances extends InstancesRef>(
    newInstances: ExtendInstances,
  ): IInjector<Instances & ExtendInstances> {
    return new Injector({
      ...this.arguments,
      ...newInstances,
    });
  }

  class<RequestedInstances extends keyof Instances>(
    ...wantedInstances: RequestedInstances[]
  ): ClassExtender<Instances, RequestedInstances> {
    const instances = this.provide(...wantedInstances);

    class ClassToExtend {
      constructor(passedInstances: Partial<SubInstances<Instances, RequestedInstances>> = {}) {
        wantedInstances.forEach((instance) => {
          this[instance as unknown as keyof this] =
            passedInstances[instance] ?? instances[instance];
        });
      }
    }

    return ClassToExtend as any as ClassExtender<Instances, RequestedInstances>;
  }

  rootClass(): ClassExtender<Instances, keyof Instances> {
    const { instances } = this;

    class ClassToExtend {
      constructor(passedInstances: Partial<SubInstances<Instances, keyof Instances>> = {}) {
        Object.keys(instances).forEach((instance) => {
          this[instance as unknown as keyof this] =
            passedInstances[instance] ?? instances[instance];
        });
      }
    }

    return ClassToExtend as any as ClassExtender<Instances, keyof Instances>;
  }

  mergedRootClass(): MergedRootInstances<Instances, keyof Instances> {
    const { instances } = this;

    class ClassToExtend {
      constructor(passedInstances: Partial<SubInstances<Instances, keyof Instances>> = {}) {
        Object.entries(instances).forEach(([name, instance]) => {
          const refInstance = passedInstances[name] ?? instance;

          const properties = Object.getOwnPropertyNames(Object.getPrototypeOf(refInstance)).filter(
            (x) => x !== 'constructor',
          );

          properties.forEach((key) => {
            const classValue = refInstance[key];

            this[key as keyof this] =
              typeof classValue === 'function' ? classValue.bind(refInstance) : classValue;
          });
        });
      }
    }

    return ClassToExtend as any as MergedRootInstances<Instances, keyof Instances>;
  }
}
